/*
 * Copyright (C) 2025 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {assertDefined} from '@common/assert';
import {Timer} from '@common/time/timer';
import {makeWarningGlobalAuthTimeout} from '@compat/env/warnings';
import {isLoggedOut} from '@compat/global_auth_checker';
import {getLogger} from '@compat/logging';

import {UserWarning} from '@messaging/user_warning';
import {KEY_FRAME_TYPE, WebCodecData} from '@trace/media_based/helpers';


import {SeekDirection} from './seek_direction';
import {
  VideoFrameCacheMessage,
  VideoFrameCacheWorkerMessage,
} from './video_frame_cache_messages';
import {
  makeWarningVideoFrameCacheStall,
  makeWarningVideoFrameCacheWorkerError,
} from './warnings';

// Type for a video frame and its rotation angle.
export type FrameAndRotationAngle = {frame: ImageBitmap; rotationAngle: number};

/**
 * Decodes and caches video frames for visualization in the UI. Uses an LRU
 * cache to store frames, limited by a max cache size. Frame decoding is
 * offloaded to a Worker to avoid stalling the UI after the cache is initially
 * populated.
 *
 * This cache is intended for use with sequential video frame updates.
 * If a target index is requested that is not within the cached key-frame
 * ranges, or if seek direction changes, the cache is cleared and decoding is
 * restarted from the key-frame range that includes the target.
 */
export class VideoFrameCache {
  private static readonly MAX_BITMAPS_PER_CACHE = 100;
  private static readonly INITIAL_BATCH_SIZE = 32;
  private static readonly PENDING_BATCH_SIZE = 16;
  private static readonly LOOKAHEAD = 8;
  /**
   * Delay (in ms) to debounce rapid timeline scrubbing so intermediate
   * seek requests are canceled before initiating expensive WebCodecs decodes.
   */
  private static readonly SEEK_DEBOUNCE_MS = 50;

  private readonly webCodecData: WebCodecData;
  private readonly keyFrameRanges: readonly KeyFrameRange[];
  private readonly pendingFrames = new Map<
    number,
    Set<{
      resolve: () => void;
      reject: (err: Error) => void;
      cancel: () => void;
    }>
  >();
  private readonly onWarning?: (warning: UserWarning) => void;

  private worker: Worker;
  private cache: FrameCache = new Map();
  private cachedRanges: KeyFrameRange[] = [];
  private cacheId = 0;
  private pendingDecodeTimeoutId?: number;
  private pendingDecodeCancel?: () => void;
  private currSeekDirection = SeekDirection.FORWARDS;
  private updatingCache = false;
  private videoCacheStall = false;
  private suppressWarnings: boolean;
  private isDestroyed = false;

  constructor(
    webCodecData: WebCodecData,
    suppressWarnings = false,
    onWarning?: (warning: UserWarning) => void,
    createWorker: () => Worker = () => this.createWorker(),
  ) {
    this.suppressWarnings = suppressWarnings;
    this.onWarning = onWarning;
    this.webCodecData = webCodecData;
    this.keyFrameRanges = this.extractKeyFrameRanges();
    this.worker = createWorker();
  }

  onDestroy() {
    this.isDestroyed = true;
    if (this.pendingDecodeCancel) {
      this.pendingDecodeCancel();
      this.pendingDecodeCancel = undefined;
    }
    this.cancelCache();
    this.cancelAllPending();
    this.worker.terminate();
  }

  reset() {
    this.cancelCache();
    this.cachedRanges = [];
    this.cache = new Map();
    this.cacheId++;
    if (this.pendingDecodeCancel) {
      this.pendingDecodeCancel();
      this.pendingDecodeCancel = undefined;
    }
    this.cancelAllPending();
  }

  private cancelAllPending() {
    this.pendingFrames.forEach((pendingFrame) => {
      pendingFrame.forEach((pending) => {
        pending.cancel();
      });
    });
    this.pendingFrames.clear();
  }

  has(index: number): boolean {
    return this.cache.has(index);
  }

  async get(
    index: number,
    seekDirection: SeekDirection,
    isRetry = false,
  ): Promise<FrameAndRotationAngle> {
    if (this.isDestroyed) {
      return new Promise<FrameAndRotationAngle>(() => {});
    }
    const seekDirectionChanged = this.currSeekDirection !== seekDirection;
    this.currSeekDirection = seekDirection;

    const keyFrameRange = this.getKeyFrameRangeForTarget(index);
    if (!keyFrameRange) {
      throw new Error(`index ${index} out of bounds`);
    }

    if (this.cache.has(index)) {
      const frame = assertDefined(this.cache.get(index));
      const range = this.getCachedRange(keyFrameRange);
      if (range && !seekDirectionChanged) {
        this.maybeFetchPendingBatch(index, range);
      }
      return {frame, rotationAngle: this.webCodecData.rotationAngle};
    }

    const range = this.cachedRanges.find(
      (r) => index >= r.decodedStart && index < r.end,
    );

    if (!seekDirectionChanged && range !== undefined) {
      const indexQueuedForwards =
        this.currSeekDirection === SeekDirection.FORWARDS &&
        index >= range.decodedEnd &&
        index < range.queuedEnd;
      const indexQueuedBackwards =
        this.currSeekDirection === SeekDirection.BACKWARDS &&
        index >= range.decodedEnd &&
        index < range.queuedEnd;
      if (indexQueuedForwards || indexQueuedBackwards) {
        return await this.waitForTargetInCache(index, range, isRetry);
      }
    }

    return this.decodeFrameFromNewRange(index, keyFrameRange, isRetry);
  }

  private decodeFrameFromNewRange(
    index: number,
    keyFrameRange: KeyFrameRange,
    isRetry: boolean,
  ): Promise<FrameAndRotationAngle> {
    if (this.pendingDecodeCancel) {
      this.pendingDecodeCancel();
      this.pendingDecodeCancel = undefined;
    }
    if (this.pendingDecodeTimeoutId !== undefined) {
      clearTimeout(this.pendingDecodeTimeoutId);
      this.pendingDecodeTimeoutId = undefined;
    }

    return new Promise<FrameAndRotationAngle>((resolve, reject) => {
      this.pendingDecodeCancel = () => {
        if (this.pendingDecodeTimeoutId !== undefined) {
          clearTimeout(this.pendingDecodeTimeoutId);
          this.pendingDecodeTimeoutId = undefined;
        }
      };
      this.pendingDecodeTimeoutId = setTimeout(() => {
        if (this.isDestroyed) {
          return;
        }
        this.pendingDecodeCancel = undefined;
        this.pendingDecodeTimeoutId = undefined;
        const cachedRange = this.getCachedRange(keyFrameRange);
        if (this.currSeekDirection === SeekDirection.FORWARDS && cachedRange) {
          this.decodeUpTo(keyFrameRange, index);
          cachedRange.lastBatchStart = index;
          this.waitForTargetInCache(index, cachedRange, isRetry).then(
            resolve,
            reject,
          );
        } else {
          this.reset();
          this.updateCache(keyFrameRange, index);
          const newCachedRange = assertDefined(
            this.getCachedRange(keyFrameRange),
          );
          this.waitForTargetInCache(index, newCachedRange, isRetry).then(
            resolve,
            reject,
          );
        }
      }, VideoFrameCache.SEEK_DEBOUNCE_MS) as unknown as number;
    });
  }

  private cancelFetch(keyFrameRange: KeyFrameRange) {
    const message: VideoFrameCacheMessage = {
      cancelFetch: true,
      keyFrameIndex: keyFrameRange.start,
    };
    this.worker.postMessage(message);
  }

  private decodeUpTo(keyFrameRange: KeyFrameRange, decodeUpTo: number) {
    const range = assertDefined(this.getCachedRange(keyFrameRange));
    range.queuedEnd = Math.min(
      range.end,
      decodeUpTo + VideoFrameCache.PENDING_BATCH_SIZE,
    );
    const message: VideoFrameCacheMessage = {
      startKeyFrameIndex: keyFrameRange.start,
      decodeUpTo,
    };
    this.worker.postMessage(message);
  }

  private getKeyFrameRangeForTarget(target: number): KeyFrameRange | undefined {
    if (target < 0 || target >= this.webCodecData.chunks.length) {
      return undefined;
    }
    return assertDefined(
      this.keyFrameRanges.find((range) => {
        return target >= range.start && target < range.end;
      }),
    );
  }

  private getCachedRange(range: {
    start: number;
    end: number;
  }): KeyFrameRange | undefined {
    return this.cachedRanges.find((r) => {
      return r.start === range.start && r.end === range.end;
    });
  }

  private updateCache(range: KeyFrameRange, target: number) {
    if (this.updatingCache) {
      return;
    }
    this.updatingCache = true;
    const isAlreadyCached = this.getCachedRange(range) !== undefined;
    this.decodeRange(range, target, isAlreadyCached);
    this.updatingCache = false;
  }

  private evictFromOldestCacheRange(numberOfFrames: number) {
    if (numberOfFrames <= 0) {
      return;
    }
    const oldestRange = this.cachedRanges[0];
    if (!oldestRange) {
      return;
    }

    let evictedFrames = 0;

    if (this.currSeekDirection === SeekDirection.FORWARDS) {
      const lim = Math.min(
        oldestRange.decodedStart + numberOfFrames,
        oldestRange.decodedEnd,
      );
      evictedFrames = lim - oldestRange.decodedStart;
      for (let i = oldestRange.decodedStart; i < lim; i++) {
        this.cache.get(i)?.close();
        this.cache.delete(i);
      }
      oldestRange.decodedStart = lim;
    } else {
      const lim = Math.max(
        oldestRange.decodedStart,
        oldestRange.decodedEnd - numberOfFrames,
      );
      evictedFrames = oldestRange.decodedEnd - lim;
      for (let i = oldestRange.decodedEnd - 1; i >= lim; i--) {
        this.cache.get(i)?.close();
        this.cache.delete(i);
      }
      oldestRange.decodedEnd = lim;
    }

    const isRangeFullyEvicted =
      this.currSeekDirection === SeekDirection.FORWARDS
        ? oldestRange.decodedStart >= oldestRange.decodedEnd
        : oldestRange.decodedEnd <= oldestRange.decodedStart;

    if (isRangeFullyEvicted) {
      this.cachedRanges.shift();
      this.evictFromOldestCacheRange(numberOfFrames - evictedFrames);
    }
  }

  private decodeRange(
    keyFrameRange: KeyFrameRange,
    target: number,
    editCachedRange = false,
  ) {
    const range = editCachedRange
      ? assertDefined(this.getCachedRange(keyFrameRange))
      : keyFrameRange;

    const fetchFromEnd = this.currSeekDirection === SeekDirection.BACKWARDS;

    let decodedStart = target;
    if (fetchFromEnd) {
      decodedStart = Math.max(
        range.start,
        editCachedRange
          ? target - VideoFrameCache.PENDING_BATCH_SIZE
          : target - VideoFrameCache.INITIAL_BATCH_SIZE,
      );
    }

    const fetchedLastFrame = fetchFromEnd
      ? decodedStart === range.start
      : decodedStart + VideoFrameCache.INITIAL_BATCH_SIZE >= range.end;

    const newRangeEnd =
      decodedStart +
      VideoFrameCache.INITIAL_BATCH_SIZE +
      1 +
      VideoFrameCache.LOOKAHEAD;

    if (editCachedRange) {
      range.decodedStart = decodedStart;
      range.decodedEnd = decodedStart;
      range.queuedEnd = Math.min(range.end, newRangeEnd);
      range.lastBatchStart = decodedStart;
      range.fetchedLastFrame = fetchedLastFrame;
    } else {
      this.cachedRanges.push({
        start: range.start,
        end: range.end,
        decodedStart,
        decodedEnd: decodedStart,
        queuedEnd: Math.min(range.end, newRangeEnd),
        lastBatchStart: decodedStart,
        fetchedLastFrame,
      });
    }

    const message: VideoFrameCacheMessage = {
      startKeyFrameIndex: range.start,
      target: decodedStart,
      chunks: this.webCodecData.chunks.slice(range.start, range.end),
    };
    this.worker.postMessage(message);
  }

  private async waitForTargetInCache(
    target: number,
    range: KeyFrameRange,
    isRetry = false,
  ): Promise<FrameAndRotationAngle> {
    if (this.cache.has(target)) {
      const frame = assertDefined(this.cache.get(target));
      this.maybeFetchPendingBatch(target, range);
      return {frame, rotationAngle: this.webCodecData.rotationAngle};
    }

    const sessionId = this.cacheId;

    return new Promise<FrameAndRotationAngle>((resolve, reject) => {
      let resolves = this.pendingFrames.get(target);
      if (!resolves) {
        resolves = new Set();
        this.pendingFrames.set(target, resolves);
      }

      const handler = {
        resolve: () => {
          clearTimeout(timeoutId);
          const frame = assertDefined(this.cache.get(target));
          this.maybeFetchPendingBatch(target, range);
          resolve({frame, rotationAngle: this.webCodecData.rotationAngle});
        },
        reject: (err: Error) => {
          clearTimeout(timeoutId);
          reject(err);
        },
        cancel: () => {
          clearTimeout(timeoutId);
        },
      };

      const timeoutId = setTimeout(() => {
        resolves = assertDefined(resolves);
        resolves.delete(handler);
        if (resolves.size === 0) {
          this.pendingFrames.delete(target);
        }

        if (this.isDestroyed || this.cacheId !== sessionId) {
          return;
        }

        if (isRetry) {
          if (!this.videoCacheStall) {
            if (!this.suppressWarnings) {
              this.onWarning?.(makeWarningVideoFrameCacheStall());
            }
            this.videoCacheStall = true;
          }
          reject(
            new Error(
              `Timed out waiting for SR frame ${target} to be decoded.`,
            ),
          );
        } else {
          this.reset();
          this.get(target, this.currSeekDirection, true).then(resolve, reject);
        }
      }, 10000);

      resolves.add(handler);
    });
  }

  /**
   * Evaluates lookahead thresholds based on the current seek direction.
   * - Forwards: Pre-fetches the next batch once the user consumes more than
   *             ENDING_BATCH_SIZE frames of the current batch.
   * - Backwards: Pre-fetches preceding batches when scrubbing backward below
   *              the PENDING_BATCH_SIZE threshold.
   */
  private maybeFetchPendingBatch(target: number, targetRange: KeyFrameRange) {
    const diff = target - targetRange.lastBatchStart;

    if (this.currSeekDirection === SeekDirection.FORWARDS) {
      const fetchNextBatch =
        diff > VideoFrameCache.PENDING_BATCH_SIZE &&
        !this.cachedRanges.some((r) => {
          return r.start === targetRange.end;
        });
      if (fetchNextBatch) {
        this.fetchNextBatch(targetRange);
      }
      return;
    }

    const fetchPrevBatch =
      diff < VideoFrameCache.PENDING_BATCH_SIZE &&
      (!targetRange.fetchedLastFrame ||
        !this.cachedRanges.some((r) => {
          return targetRange.start - 1 < r.decodedEnd;
        }));

    if (fetchPrevBatch) {
      this.fetchPrevBatch(targetRange);
    }
  }

  private fetchNextBatch(range: KeyFrameRange) {
    range.lastBatchStart += VideoFrameCache.PENDING_BATCH_SIZE;
    range.fetchedLastFrame =
      range.lastBatchStart + VideoFrameCache.PENDING_BATCH_SIZE >= range.end;
    range.queuedEnd = Math.min(
      range.end,
      range.queuedEnd + VideoFrameCache.PENDING_BATCH_SIZE,
    );
    const message: VideoFrameCacheMessage = {
      fetchNextBatch: true,
      startKeyFrameIndex: range.start,
    };
    this.worker.postMessage(message);
  }

  private fetchPrevBatch(range: KeyFrameRange) {
    const target = range.lastBatchStart - 1;
    if (target >= range.start) {
      this.decodeRange(range, target, true);
    }
    if (
      range.lastBatchStart - VideoFrameCache.PENDING_BATCH_SIZE <
      range.start
    ) {
      const remTarget = range.start - 1;
      const remRange = this.getKeyFrameRangeForTarget(remTarget);
      if (remRange) {
        this.decodeRange(remRange, remTarget);
      }
    }
  }

  private extractKeyFrameRanges(): KeyFrameRange[] {
    const keyFrameRanges: KeyFrameRange[] = [];
    let lastKeyFrame: number | undefined;
    for (const [i, chunk] of this.webCodecData.chunks.entries()) {
      if (chunk.type !== KEY_FRAME_TYPE) {
        continue;
      }
      if (lastKeyFrame !== undefined) {
        keyFrameRanges.push(this.makeKeyFrameRange(lastKeyFrame, i));
      }
      lastKeyFrame = i;
    }
    if (lastKeyFrame !== undefined) {
      keyFrameRanges.push(
        this.makeKeyFrameRange(lastKeyFrame, this.webCodecData.chunks.length),
      );
    }
    return keyFrameRanges;
  }

  private makeKeyFrameRange(start: number, end: number): KeyFrameRange {
    return {
      start,
      end,
      decodedEnd: start,
      decodedStart: start,
      queuedEnd: start,
      lastBatchStart: start,
      fetchedLastFrame: false,
    };
  }

  private createWorker(): Worker {
    const worker = new Worker(new URL('./video_frame_cache.worker', import.meta.url), {type: 'module',});
    const logger = getLogger('VideoFrameCache');

    worker.onmessage = (event: MessageEvent<VideoFrameCacheWorkerMessage>) => {
      if (event.data.error !== undefined) {
        logger.error(event.data.error.message);
        if (!this.suppressWarnings) {
          this.onWarning?.(
            makeWarningVideoFrameCacheWorkerError(event.data.error.message),
          );
        }
        return;
      }

      if (event.data.imageIndex !== undefined && event.data.image) {
        const imgIndex = event.data.imageIndex;
        this.cache.set(imgIndex, event.data.image);
        const range = this.cachedRanges.find(
          (r) => imgIndex >= r.start && imgIndex < r.end,
        );
        if (range) {
          range.decodedStart = Math.min(range.decodedStart, imgIndex);
          range.decodedEnd = Math.max(range.decodedEnd, imgIndex + 1);
        }

        const pendingFrames = this.pendingFrames.get(imgIndex);
        if (pendingFrames) {
          this.pendingFrames.delete(imgIndex);
          pendingFrames.forEach((pending) => {
            pending.resolve();
          });
        }

        if (this.cache.size > VideoFrameCache.MAX_BITMAPS_PER_CACHE) {
          this.evictFromOldestCacheRange(
            this.cache.size - VideoFrameCache.MAX_BITMAPS_PER_CACHE,
          );
        }
      }

      if (event.data.fetchingPendingRange && event.data.target !== undefined) {
        const range = this.getKeyFrameRangeForTarget(event.data.target);
        if (range) {
          this.decodeRange(range, range.start);
        }
      }

      if (event.data.resetDecodedEnd !== undefined) {
        const {startKeyFrameIndex, decodedEnd} = event.data.resetDecodedEnd;
        const range = this.cachedRanges.find(
          (r) => r.start === startKeyFrameIndex,
        );
        if (range) {
          range.decodedEnd = decodedEnd;
          range.lastBatchStart = Math.min(
            range.lastBatchStart,
            decodedEnd - VideoFrameCache.PENDING_BATCH_SIZE,
          );
        }
      }
    };

    worker.onerror = async (error) => {
      if (this.suppressWarnings) {
        return;
      }
      if (await isLoggedOut()) {
        this.onWarning?.(makeWarningGlobalAuthTimeout());
        return;
      }
      this.onWarning?.(makeWarningVideoFrameCacheWorkerError(error.message));
    };

    // initialize variables to reduce amount of data that needs to be cloned
    // with each decode request
    const decoderConfigMessage: VideoFrameCacheMessage = {
      videoDecoderConfig: this.webCodecData.config,
    };
    worker.postMessage(decoderConfigMessage);
    const initialBatchSizeMessage: VideoFrameCacheMessage = {
      initialBatchSize: VideoFrameCache.INITIAL_BATCH_SIZE,
    };
    worker.postMessage(initialBatchSizeMessage);
    const pendingBatchSizeMessage: VideoFrameCacheMessage = {
      pendingBatchSize: VideoFrameCache.PENDING_BATCH_SIZE,
    };
    worker.postMessage(pendingBatchSizeMessage);
    return worker;
  }

  private cancelCache() {
    this.cachedRanges.forEach((range) => {
      this.cancelFetch(range);
    });
    this.cache.forEach((image) => {
      image.close();
    });
  }
}

type FrameCache = Map<number, ImageBitmap>;

interface KeyFrameRange {
  /** Absolute index of the keyframe starting this group of frames */
  start: number;
  /** Absolute index immediately after the last frame in this range (excl.) */
  end: number;
  /** First frame index currently decoded and available in the cache */
  decodedStart: number;
  /** Index up to which the worker has completed decoding (excl.) */
  decodedEnd: number;
  /** Index up to which decode requests dispatched to worker (excl.) */
  queuedEnd: number;
  /** First frame index of most recently requested batch */
  lastBatchStart: number;
  /** Whether request for final batch in this range has already been sent */
  fetchedLastFrame: boolean;
}

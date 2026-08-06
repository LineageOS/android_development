/*
 * Copyright (C) 2026 The Android Open Source Project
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
import {parseWebCodecData, WebCodecData} from '@trace/media_based/helpers';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {VideoFrameCache} from '@trace/media_based/video_frame_cache';

/**
 * Asynchronous wrapper around VideoFrameCache for the main screen recording
 * overlay. Owned by screen recording parsers.
 */
export class VideoOverlayDecoder {
  private readonly initCachePromise: Promise<void>;
  private videoFrameCache: VideoFrameCache | undefined = undefined;
  private lastIndex: number | undefined;
  private lastDirection = SeekDirection.FORWARDS;
  private isDestroyed = false;

  constructor(
    private readonly videoData: Uint8Array,
    private readonly parseWebCodecDataStrategy = parseWebCodecData,
  ) {
    this.initCachePromise = this.initCache();
  }

  async getFrame(
    index: number,
  ): Promise<{frame: ImageBitmap; rotationAngle: number}> {
    let direction = SeekDirection.FORWARDS;
    if (this.lastIndex !== undefined) {
      if (index < this.lastIndex) {
        direction = SeekDirection.BACKWARDS;
      } else if (index === this.lastIndex) {
        direction = this.lastDirection;
      }
    }
    this.lastIndex = index;
    this.lastDirection = direction;
    await this.initCachePromise;
    const cache = assertDefined(this.videoFrameCache, () => 'cache destroyed');
    return cache.get(index, direction);
  }

  onDestroy() {
    this.isDestroyed = true;
    this.videoFrameCache?.onDestroy();
  }

  private async initCache() {
    const webCodecData = await this.parseWebCodecDataStrategy(this.videoData);
    if (this.isDestroyed) {
      return;
    }
    this.videoFrameCache = new VideoFrameCache(webCodecData, true);
  }
}

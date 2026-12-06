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

import {
  VideoFrameCacheMessage,
  VideoFrameCacheWorkerMessage,
} from './video_frame_cache_messages';

// must be initialized before any decoding is requested
let videoDecoderConfig: VideoDecoderConfig;
let initialBatchSize = 32;
let pendingBatchSize = 16;

let decodingQueue = Promise.resolve();
let cancelQueue = Promise.resolve();

// For forwards playback, decoders are stored by absolute key frame start index
// for the key-frame range they are decoding, and tracked by an interface with
// the following fields:
interface Tracker {
  chunks: EncodedVideoChunk[];
  absoluteDecodedFrameIndex: number;
  lastQueuedChunkIndex: number;
  frameDecoder?: VideoDecoder;
  startKeyFrameIndex: number;
  target: number;
}

const trackers = new Map<number, Tracker>();

const selfAsWorker = self;

selfAsWorker.addEventListener(
  'message',
  async (event: MessageEvent<VideoFrameCacheMessage>) => {
    const data = event.data;
    if (data.videoDecoderConfig) {
      onVideoDecoderConfig(data.videoDecoderConfig);
      return;
    }

    if (data.initialBatchSize !== undefined) {
      onInitialBatchSize(data.initialBatchSize);
      return;
    }

    if (data.pendingBatchSize !== undefined) {
      onPendingBatchSize(data.pendingBatchSize);
      return;
    }

    if (data.cancelFetch && data.keyFrameIndex !== undefined) {
      onCancelFetch(data.keyFrameIndex);
      return;
    }

    if (data.fetchNextBatch && data.startKeyFrameIndex !== undefined) {
      onFetchNextBatch(data.startKeyFrameIndex);
      return;
    }

    if (
      data.chunks &&
      data.startKeyFrameIndex !== undefined &&
      data.target !== undefined
    ) {
      onChunks(data.startKeyFrameIndex, data.target, data.chunks);
      return;
    }

    if (
      data.decodeUpTo !== undefined &&
      data.startKeyFrameIndex !== undefined
    ) {
      onDecodeUpTo(data.startKeyFrameIndex, data.decodeUpTo);
      return;
    }
  },
);

function onVideoDecoderConfig(config: VideoDecoderConfig) {
  videoDecoderConfig = config;
}

function onInitialBatchSize(size: number) {
  initialBatchSize = size;
}

function onPendingBatchSize(size: number) {
  pendingBatchSize = size;
}

function onCancelFetch(keyFrameIndex: number) {
  cancelQueue = cancelQueue.then(async () => {
    trackers.get(keyFrameIndex)?.frameDecoder?.close();
    trackers.delete(keyFrameIndex);
  });
}

function onFetchNextBatch(startKeyFrameIndex: number) {
  decodingQueue = decodingQueue
    .then(async () => {
      const tracker = trackers.get(startKeyFrameIndex);
      if (!tracker?.frameDecoder) {
        return;
      }

      let i;
      const start = tracker.lastQueuedChunkIndex + 1;
      const end = start + pendingBatchSize;
      const lim = Math.min(end, tracker.chunks.length);

      for (i = start; i < lim; i++) {
        if (tracker.frameDecoder.state === 'closed') {
          break;
        }
        tracker.frameDecoder.decode(tracker.chunks[i]);
        tracker.lastQueuedChunkIndex++;
      }

      if (lim === tracker.chunks.length) {
        await tracker.frameDecoder.flush();
      }

      if (end > tracker.chunks.length) {
        const res: VideoFrameCacheWorkerMessage = {
          fetchingPendingRange: true,
          target: startKeyFrameIndex + tracker.chunks.length,
        };
        selfAsWorker.postMessage(res);
      }
    })
    .catch((e) => {
      const errStr = e.toString();
      if (
        errStr.includes('AbortError') ||
        errStr.includes('Aborted due to close')
      ) {
        return;
      }
      const res: VideoFrameCacheWorkerMessage = {
        error: e,
      };
      selfAsWorker.postMessage(res);
    });
}

function onDecodeUpTo(startKeyFrameIndex: number, targetIndex: number) {
  decodingQueue = decodingQueue
    .then(async () => {
      const tracker = trackers.get(startKeyFrameIndex);
      if (!tracker?.frameDecoder) {
        return;
      }

      tracker.target = targetIndex;

      let start = tracker.lastQueuedChunkIndex + 1;
      if (targetIndex < start) {
        const decodedEnd = Math.min(
          targetIndex + pendingBatchSize,
          startKeyFrameIndex + tracker.chunks.length,
        );
        selfAsWorker.postMessage({
          log: `recreating decoder: targetIndex ${targetIndex} < start ${start}`,
          resetDecodedEnd: {
            startKeyFrameIndex,
            decodedEnd,
          },
        });
        tracker.frameDecoder.close();
        const onOutput = (frame: VideoFrame) => onFrameOutput(tracker, frame);
        tracker.frameDecoder = createFrameDecoder(onOutput);
        tracker.lastQueuedChunkIndex = -1;
        tracker.absoluteDecodedFrameIndex = startKeyFrameIndex;
        start = 0;
      }

      const end = targetIndex - startKeyFrameIndex + pendingBatchSize;
      const lim = Math.min(end, tracker.chunks.length);

      for (let i = start; i < lim; i++) {
        if (tracker.frameDecoder.state === 'closed') {
          break;
        }
        tracker.frameDecoder.decode(tracker.chunks[i]);
        tracker.lastQueuedChunkIndex++;
      }

      if (lim === tracker.chunks.length) {
        await tracker.frameDecoder.flush();
      }
    })
    .catch((e) => {
      const errStr = e.toString();
      if (
        errStr.includes('AbortError') ||
        errStr.includes('Aborted due to close')
      ) {
        return;
      }
      const res: VideoFrameCacheWorkerMessage = {
        error: e,
      };
      selfAsWorker.postMessage(res);
    });
}

function onChunks(
  startKeyFrameIndex: number,
  target: number,
  chunks: EncodedVideoChunk[],
) {
  const decode = async () => {
    await cancelQueue;
    await startDecodingChunks(startKeyFrameIndex, target, chunks);
  };
  decodingQueue = decodingQueue.then(decode).catch((e) => {
    const errStr = e.toString();
    if (
      errStr.includes('AbortError') ||
      errStr.includes('Aborted due to close')
    ) {
      return;
    }
    const res: VideoFrameCacheWorkerMessage = {
      error: e,
    };
    selfAsWorker.postMessage(res);
  });
}

async function startDecodingChunks(
  startKeyFrameIndex: number,
  target: number,
  chunks: EncodedVideoChunk[],
) {
  const oldTracker = trackers.get(startKeyFrameIndex);
  if (oldTracker) {
    oldTracker.frameDecoder?.close();
    trackers.delete(startKeyFrameIndex);
  }

  // frameDecoder lazily set so tracker can be referenced in onOutput
  const tracker: Tracker = {
    frameDecoder: undefined,
    chunks,
    absoluteDecodedFrameIndex: startKeyFrameIndex,
    lastQueuedChunkIndex: -1,
    startKeyFrameIndex,
    target,
  };

  const onOutput = (frame: VideoFrame) => onFrameOutput(tracker, frame);

  tracker.frameDecoder = createFrameDecoder(onOutput);
  trackers.set(startKeyFrameIndex, tracker);

  const LOOKAHEAD = 8;
  const batchEnd =
    target - startKeyFrameIndex + initialBatchSize + 1 + LOOKAHEAD;
  const chunksToDecode = Math.min(batchEnd, tracker.chunks.length);
  for (let i = 0; i < chunksToDecode; i++) {
    if (tracker.frameDecoder.state === 'closed') {
      break;
    }
    tracker.frameDecoder.decode(tracker.chunks[i]);
    tracker.lastQueuedChunkIndex++;
  }

  if (tracker.lastQueuedChunkIndex === tracker.chunks.length - 1) {
    await tracker.frameDecoder.flush();
  }
}

function createFrameDecoder(onOutput: (frame: VideoFrame) => boolean) {
  const decoder = new VideoDecoder({
    output: (frame) => {
      const success = onOutput(frame);
      if (!success) {
        decoder.close();
      }
    },
    error: (e) => {
      const errStr = e.toString();
      if (
        errStr.includes('AbortError') ||
        errStr.includes('Aborted due to close')
      ) {
        return;
      }
      const res: VideoFrameCacheWorkerMessage = {
        error: e,
      };
      selfAsWorker.postMessage(res);
    },
  });
  decoder.configure(videoDecoderConfig);
  return decoder;
}

function onFrameOutput(tracker: Tracker, frame: VideoFrame): boolean {
  if (tracker.frameDecoder?.state === 'closed') {
    frame.close();
    return false;
  }

  const imageIndex = tracker.absoluteDecodedFrameIndex;
  if (imageIndex >= tracker.target) {
    createImageBitmap(frame)
      .then((buffer) => {
        frame.close();

        const res: VideoFrameCacheWorkerMessage = {
          imageIndex,
          image: buffer,
        };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        selfAsWorker.postMessage(res, [buffer] as any);
      })
      .catch((e: Error) => {
        frame.close();
        const res: VideoFrameCacheWorkerMessage = {
          error: e,
        };
        selfAsWorker.postMessage(res);
      });
  } else {
    frame.close();
  }

  if (imageIndex === tracker.startKeyFrameIndex + tracker.chunks.length) {
    tracker.frameDecoder?.close();
    trackers.delete(tracker.startKeyFrameIndex);
  }

  tracker.absoluteDecodedFrameIndex++;
  return true;
}

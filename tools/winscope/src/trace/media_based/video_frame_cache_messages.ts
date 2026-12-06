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

/**
 * Messages sent from the UI to the VideoFrameCacheWorker.
 */
export declare interface VideoFrameCacheMessage {
  videoDecoderConfig?: VideoDecoderConfig;
  initialBatchSize?: number;
  pendingBatchSize?: number;
  cancelFetch?: boolean;
  keyFrameIndex?: number;
  fetchNextBatch?: boolean;
  startKeyFrameIndex?: number;
  target?: number;
  chunks?: EncodedVideoChunk[];
  decodeUpTo?: number;
}

/**
 * Messages sent from the VideoFrameCacheWorker to the UI.
 */
export declare interface VideoFrameCacheWorkerMessage {
  log?: string;
  error?: Error;
  imageIndex?: number;
  image?: ImageBitmap;
  fetchingPendingRange?: boolean;
  target?: number;
  resetDecodedEnd?: {
    startKeyFrameIndex: number;
    decodedEnd: number;
  };
}

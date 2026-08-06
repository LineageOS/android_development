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
import {parseWebCodecData, WebCodecData} from '@trace/media_based/helpers';
import {MediaBasedFrame} from '@trace/media_based/media_based_frame';

import {SeekDirection} from './seek_direction';
import {VideoFrameCache} from './video_frame_cache';

/**
 * Represents the visual thumbnail preview for screen recording traces.
 * Uses video frame cache for reduced latency scrubbing.
 */
export class Thumbnail {
  private videoFrameCache: VideoFrameCache | undefined = undefined;
  private webCodecData: WebCodecData | undefined = undefined;
  private thumbWidth = 150;
  private thumbHeight = 300;
  private initCachePromise: Promise<void>;

  constructor(
    private readonly videoData: Uint8Array,
    private readonly parseWebCodecDataStrategy = parseWebCodecData,
  ) {
    this.initCachePromise = new Promise<void>((resolve) => {
      this.initCache().then(() => {
        resolve();
      });
    });
  }

  async getThumbWidth(): Promise<number> {
    await this.initCachePromise;
    return this.thumbWidth;
  }

  async getThumbHeight(): Promise<number> {
    await this.initCachePromise;
    return this.thumbHeight;
  }

  async drawFrame(
    canvas: HTMLCanvasElement,
    index: number,
    direction: SeekDirection,
  ): Promise<boolean> {
    try {
      const {frame, rotationAngle} = await this.getFrame(index, direction);
      const shouldFlip = rotationAngle % 180 !== 0;

      new MediaBasedFrame(frame, rotationAngle, undefined, {
        width: shouldFlip ? this.thumbHeight : this.thumbWidth,
        height: shouldFlip ? this.thumbWidth : this.thumbHeight,
      }).tryDrawOnCanvas(canvas, true);
      return true;
    } catch (e) {
      return false;
    }
  }

  async getFrame(
    index: number,
    direction: SeekDirection,
  ): Promise<{frame: ImageBitmap; rotationAngle: number}> {
    await this.initCachePromise;
    return assertDefined(this.videoFrameCache).get(index, direction);
  }

  isFrameCached(index: number): boolean {
    return this.videoFrameCache?.has(index) ?? false;
  }

  onDestroy() {
    this.videoFrameCache?.onDestroy();
  }

  private async initCache() {
    this.webCodecData = await this.parseWebCodecDataStrategy(this.videoData);
    this.videoFrameCache = new VideoFrameCache(this.webCodecData, true);

    const width = assertDefined(this.webCodecData.config.codedWidth);
    const height = assertDefined(this.webCodecData.config.codedHeight);
    const shouldFlip = this.webCodecData.rotationAngle % 180 !== 0;

    const baseWidth = 150;
    this.thumbWidth = baseWidth;
    if (shouldFlip) {
      this.thumbHeight = Math.floor((width * baseWidth) / height);
    } else {
      this.thumbHeight = Math.floor((height * baseWidth) / width);
    }
  }
}

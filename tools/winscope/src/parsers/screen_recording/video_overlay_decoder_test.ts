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

import {WebCodecData} from '@trace/media_based/helpers';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {VideoFrameCache} from '@trace/media_based/video_frame_cache';
import {VideoOverlayDecoder} from './video_overlay_decoder';

describe('VideoOverlayDecoder', () => {
  let decoder: VideoOverlayDecoder;
  let parseWebCodecDataSpy: jasmine.Spy;
  let videoFrameCacheGetSpy: jasmine.Spy;
  let videoFrameCacheOnDestroySpy: jasmine.Spy;
  let mockVideoData: Uint8Array;
  let mockWebCodecData: WebCodecData;

  beforeEach(() => {
    mockVideoData = new Uint8Array([1, 2, 3]);
    const config = {
      codec: 'avc1.64001f',
      codedWidth: 640,
      codedHeight: 360,
    };
    mockWebCodecData = {
      chunks: [],
      rotationAngle: 0,
      config,
      duration: 0,
    };

    parseWebCodecDataSpy = jasmine
      .createSpy()
      .and.returnValue(Promise.resolve(mockWebCodecData));

    videoFrameCacheGetSpy = spyOn(
      VideoFrameCache.prototype,
      'get',
    ).and.callFake((index) => {
      return Promise.resolve({
        frame: jasmine.createSpyObj<ImageBitmap>('image', ['close']),
        rotationAngle: 0,
      });
    });
    videoFrameCacheOnDestroySpy = spyOn(VideoFrameCache.prototype, 'onDestroy');
  });

  afterEach(() => {
    decoder.onDestroy();
  });

  it('initializes cache on construction', async () => {
    decoder = new VideoOverlayDecoder(mockVideoData, parseWebCodecDataSpy);
    expect(parseWebCodecDataSpy).toHaveBeenCalledOnceWith(mockVideoData);
    await decoder.getFrame(0);
  });

  it('automatically calculates seek direction when direction is undefined', async () => {
    decoder = new VideoOverlayDecoder(mockVideoData, parseWebCodecDataSpy);
    await decoder.getFrame(0);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      0,
      SeekDirection.FORWARDS,
    );

    await decoder.getFrame(5);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      5,
      SeekDirection.FORWARDS,
    );

    await decoder.getFrame(2);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      2,
      SeekDirection.BACKWARDS,
    );

    await decoder.getFrame(10);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      10,
      SeekDirection.FORWARDS,
    );

    // If index is same as lastIndex, reuse lastDirection
    await decoder.getFrame(10);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      10,
      SeekDirection.FORWARDS,
    );

    await decoder.getFrame(3);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      3,
      SeekDirection.BACKWARDS,
    );

    await decoder.getFrame(3);
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      3,
      SeekDirection.BACKWARDS,
    );
  });

  it('delegates onDestroy to videoFrameCache', async () => {
    decoder = new VideoOverlayDecoder(mockVideoData, parseWebCodecDataSpy);
    await decoder.getFrame(0);
    decoder.onDestroy();
    expect(videoFrameCacheOnDestroySpy).toHaveBeenCalledOnceWith();
  });

  it('does not initialize cache if destroyed during initialization', async () => {
    let resolveParsePromise: ((data: WebCodecData) => void) | undefined;
    parseWebCodecDataSpy.and.returnValue(
      new Promise<WebCodecData>((resolve) => {
        resolveParsePromise = resolve;
      }),
    );
    decoder = new VideoOverlayDecoder(mockVideoData, parseWebCodecDataSpy);
    decoder.onDestroy();
    resolveParsePromise?.(mockWebCodecData);
    await expectAsync(
      decoder.getFrame(0),
    ).toBeRejected();
  });
});

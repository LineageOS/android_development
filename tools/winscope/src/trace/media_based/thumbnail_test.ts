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

import {WebCodecData} from '@trace/media_based/helpers';
import {MediaBasedFrame} from '@trace/media_based/media_based_frame';

import {SeekDirection} from './seek_direction';
import {Thumbnail} from './thumbnail';
import {VideoFrameCache} from './video_frame_cache';

describe('Thumbnail', () => {
  let thumbnail: Thumbnail;
  let parseWebCodecDataSpy: jasmine.Spy;
  let videoFrameCacheGetSpy: jasmine.Spy;
  let videoFrameCacheHasSpy: jasmine.Spy<(index: number) => boolean>;
  let videoFrameCacheOnDestroySpy: jasmine.Spy;
  let mediaBasedFrameTryDrawSpy: jasmine.Spy<
    (canvas: HTMLCanvasElement, updateCanvasDimensions: boolean) => void
  >;

  const mockVideoData = new Uint8Array([1, 2, 3]);
  const config = {
    codec: 'avc1.64001f',
    codedWidth: 640,
    codedHeight: 360,
  };
  const mockWebCodecDataNoRotation: WebCodecData = {
    chunks: [],
    rotationAngle: 0,
    config,
    duration: 0,
  };
  const mockWebCodecDataWithRotation: WebCodecData = {
    chunks: [],
    rotationAngle: 90,
    config,
    duration: 0,
  };

  beforeEach(() => {
    parseWebCodecDataSpy = jasmine
      .createSpy()
      .and.returnValue(Promise.resolve(mockWebCodecDataNoRotation));

    videoFrameCacheHasSpy = spyOn(
      VideoFrameCache.prototype,
      'has',
    ).and.returnValue(false);

    videoFrameCacheGetSpy = spyOn(
      VideoFrameCache.prototype,
      'get',
    ).and.callFake((index) => {
      videoFrameCacheHasSpy.withArgs(index).and.returnValue(true);
      return Promise.resolve({
        frame: jasmine.createSpyObj<ImageBitmap>('image', ['close']),
        rotationAngle: 0,
      });
    });
    videoFrameCacheOnDestroySpy = spyOn(VideoFrameCache.prototype, 'onDestroy');
    mediaBasedFrameTryDrawSpy = spyOn(
      MediaBasedFrame.prototype,
      'tryDrawOnCanvas',
    );
  });

  afterEach(() => {
    thumbnail.onDestroy();
  });

  it('initializes cache on construction', async () => {
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    expect(parseWebCodecDataSpy).toHaveBeenCalledOnceWith(mockVideoData);
    const width = await thumbnail.getThumbWidth();
    const height = await thumbnail.getThumbHeight();
    expect(width).toEqual(150);
    expect(height).toEqual(84);
  });

  it('calculates dimensions properly when rotated', async () => {
    parseWebCodecDataSpy.and.returnValue(
      Promise.resolve(mockWebCodecDataWithRotation),
    );
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);

    const width = await thumbnail.getThumbWidth();
    const height = await thumbnail.getThumbHeight();

    expect(width).toEqual(150);
    expect(height).toEqual(266);
  });

  it('delegates isFrameCached to videoFrameCache', async () => {
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    expect(thumbnail.isFrameCached(5)).toBeFalse();
    const canvas = document.createElement('canvas');
    await thumbnail.drawFrame(canvas, 5, SeekDirection.FORWARDS);
    expect(thumbnail.isFrameCached(5)).toBeTrue();
    expect(videoFrameCacheHasSpy).toHaveBeenCalledWith(5);
  });

  it('delegates getFrame to videoFrameCache', async () => {
    const mockFrame = jasmine.createSpyObj<ImageBitmap>('image', ['close']);
    videoFrameCacheGetSpy.and.returnValue(
      Promise.resolve({
        frame: mockFrame,
        rotationAngle: 90,
      }),
    );
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    const result = await thumbnail.getFrame(42, SeekDirection.FORWARDS);
    expect(result).toEqual({frame: mockFrame, rotationAngle: 90});
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      42,
      SeekDirection.FORWARDS,
    );
  });

  it('draws frame on canvas with correct aspect ratio mapping', async () => {
    const canvas = document.createElement('canvas');
    const mockFrame = jasmine.createSpyObj<ImageBitmap>('image', ['close']);
    videoFrameCacheGetSpy.and.returnValue(
      Promise.resolve({
        frame: mockFrame,
        rotationAngle: 90,
      }),
    );
    parseWebCodecDataSpy.and.returnValue(
      Promise.resolve(mockWebCodecDataWithRotation),
    );
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);

    const result = await thumbnail.drawFrame(
      canvas,
      42,
      SeekDirection.FORWARDS,
    );

    expect(result).toBeTrue();
    expect(videoFrameCacheGetSpy).toHaveBeenCalledWith(
      42,
      SeekDirection.FORWARDS,
    );

    expect(mediaBasedFrameTryDrawSpy).toHaveBeenCalledWith(canvas, true);
    const mediaBasedFrame = mediaBasedFrameTryDrawSpy.calls.mostRecent()
      .object as MediaBasedFrame<ImageBitmap>;
    expect(mediaBasedFrame['image']).toBe(mockFrame);
    expect(mediaBasedFrame['rotationAngle']).toBe(90);
    expect(mediaBasedFrame.size).toEqual({width: 266, height: 150});
  });

  it('returns false when drawFrame fails', async () => {
    const canvas = document.createElement('canvas');
    videoFrameCacheGetSpy.and.rejectWith(new Error('Failed to get frame'));
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    const result = await thumbnail.drawFrame(
      canvas,
      42,
      SeekDirection.FORWARDS,
    );
    expect(result).toBe(false);
  });

  it('calls onDestroy on videoFrameCache on destroy', async () => {
    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    thumbnail.onDestroy();
    expect(videoFrameCacheOnDestroySpy).not.toHaveBeenCalled();

    thumbnail = new Thumbnail(mockVideoData, parseWebCodecDataSpy);
    await thumbnail.getThumbWidth();

    thumbnail.onDestroy();
    expect(videoFrameCacheOnDestroySpy).toHaveBeenCalled();
  });
});

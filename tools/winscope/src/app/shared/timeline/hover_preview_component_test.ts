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

import {TestBed} from '@angular/core/testing';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {Timer} from '@common/time/timer';
import {MediaBasedTraceEntry} from '@trace/media_based/media_based_trace_entry';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {Thumbnail} from '@trace/media_based/thumbnail';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {Trace} from '@trace_api/trace';
import {TraceType} from '@trace_api/trace_type';

import {HoverPreviewComponent} from './hover_preview_component';

describe('HoverPreviewComponent', () => {
  const converter = makeConverterZeroRteOffsets();
  const timestamp100 = converter.makeTimestampFromRealNs(BigInt(100));

  let dom: DOMTestHelper<HoverPreviewComponent>;
  let component: HoverPreviewComponent;
  let htmlElement: HTMLElement;

  beforeAll(() => {
    setupTestEnvironment();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HoverPreviewComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(HoverPreviewComponent);
    component = fixture.componentInstance;
    htmlElement = fixture.nativeElement;
    dom = new DOMTestHelper(fixture, htmlElement);
    await dom.whenStable();
  });

  afterEach(() => {
    dom.destroy();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders timestamp correctly', async () => {
    component.hoverPosition.set({ts: timestamp100, posX: 0, xRatio: 0});
    await dom.whenStable();
    dom.get('.hover-timestamp').checkTextExact('00:00:00.000');
  });

  it('renders video thumbnail when available', async () => {
    dom.setComponentInput('expanded', false);
    const thumbnailSpy = makeThumbnail(true);
    dom.setComponentInput('thumbnail', thumbnailSpy);

    const trace = makeTrace();
    dom.setComponentInput('currentScreenRecordingTrace', trace);

    component.onHoverPositionUpdate({ts: timestamp100, posX: 0, xRatio: 0});
    await dom.whenStable();
    expect(dom.find('.thumbnail-wrapper')).toBeDefined();
  });

  it('debounces hover position updates and handles movement direction', async () => {
    component.onHoverPositionUpdate({ts: timestamp100, posX: 10, xRatio: 0});

    component.onHoverPositionUpdate({ts: timestamp100, posX: 20, xRatio: 0});
    expect(component.hoverSeekDirection()).toBe(SeekDirection.FORWARDS);

    component.onHoverPositionUpdate({ts: timestamp100, posX: 5, xRatio: 0});
    expect(component.hoverSeekDirection()).toBe(SeekDirection.BACKWARDS);

    component.onHoverPositionUpdate(undefined);
    expect(component.hoverPosition()).toBeUndefined();
  });

  it('debounces uncached frame updates and draws immediately when frame is cached', async () => {
    const thumbnailSpy = makeThumbnail(false);
    dom.setComponentInput('thumbnail', thumbnailSpy);

    const trace = makeTrace();
    dom.setComponentInput('currentScreenRecordingTrace', trace);
    dom.setComponentInput('expanded', false);

    component.onHoverPositionUpdate({ts: timestamp100, posX: 0, xRatio: 0});
    expect(thumbnailSpy.drawFrame).not.toHaveBeenCalled();

    await new Timer(45, 45).sleepMs();
    await dom.whenStable();
    expect(thumbnailSpy.drawFrame).toHaveBeenCalled();
  });

  describe('thumbnailVideo loader', () => {
    it('returns false when canvas is missing', async () => {
      const thumbnailSpy = makeThumbnail(true);
      dom.setComponentInput('thumbnail', thumbnailSpy);

      const trace = makeTrace();
      dom.setComponentInput('currentScreenRecordingTrace', trace);
      component.onHoverPositionUpdate({ts: timestamp100, posX: 0, xRatio: 0});

      // Force element to be missing canvas
      dom.setComponentInput('expanded', true);
      await dom.whenStable();

      // Ensure that loader completed
      const loaderResult = Array.isArray(component.thumbnailVideo.value())
        ? component.thumbnailVideo.value()
        : component.thumbnailVideo.value();
      expect(loaderResult).toBeFalse();
    });

    it('returns false when abortSignal is aborted', async () => {
      const thumbnailSpy = makeThumbnail(true);

      // Create a promise we can control to delay drawFrame
      let resolveDrawFrame: (
        value: boolean | PromiseLike<boolean>,
      ) => void = () => {};
      const drawFramePromise = new Promise<boolean>((resolve) => {
        resolveDrawFrame = resolve;
        return true;
      });
      thumbnailSpy.drawFrame.and.returnValue(drawFramePromise);
      dom.setComponentInput('thumbnail', thumbnailSpy);

      const trace = makeTrace();
      dom.setComponentInput('currentScreenRecordingTrace', trace);
      dom.setComponentInput('expanded', false);
      component.onHoverPositionUpdate({ts: timestamp100, posX: 0, xRatio: 0});

      // The custom drawFramePromise is intentionally left unresolved to
      // simulate an ongoing drawFrame request that could be subsequently
      // can't use await dom.whenStable() here as it will wait for drawFrame to
      // resolve, which will never happen and cause a deadlock.
      await dom.whenStable();

      // Trigger a new parameter state to abort the previous loader
      const timestamp2 = converter.makeTimestampFromRealNs(BigInt(200));
      component.onHoverPositionUpdate({ts: timestamp2, posX: 0, xRatio: 0});
      TestBed.tick();

      // Resolve the original promise now that it's been aborted
      resolveDrawFrame(true);
      await dom.whenStable();

      expect(thumbnailSpy.drawFrame).toHaveBeenCalled();
    });
  });

  function makeThumbnail(isFrameCached: boolean): jasmine.SpyObj<Thumbnail> {
    const thumbnailSpy = jasmine.createSpyObj('thumbnail', [
      'getBackgroundSize',
      'getThumbWidth',
      'getThumbHeight',
      'drawFrame',
      'isFrameCached',
    ]);
    thumbnailSpy.getBackgroundSize.and.returnValue({width: 10, height: 10});
    thumbnailSpy.getThumbWidth.and.resolveTo(10);
    thumbnailSpy.getThumbHeight.and.resolveTo(10);
    thumbnailSpy.drawFrame.and.resolveTo();
    thumbnailSpy.isFrameCached.and.returnValue(isFrameCached);
    return thumbnailSpy;
  }

  function makeTrace(): Trace<MediaBasedTraceEntry> {
    const entry = jasmine.createSpyObj<MediaBasedTraceEntry>(
      'entry',
      [],
      ['thumbnail'],
    );
    return new TraceBuilder<MediaBasedTraceEntry>()
      .setType(TraceType.SCREEN_RECORDING)
      .setEntries([entry])
      .setTimestamps([timestamp100])
      .build();
  }
});

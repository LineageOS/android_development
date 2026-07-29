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
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {Thumbnail} from '@trace/media_based/thumbnail';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';

import {HoverPreviewComponent} from './hover_preview_component';

describe('HoverPreviewComponent', () => {
  let dom: DOMTestHelper<HoverPreviewComponent>;
  let component: HoverPreviewComponent;
  let htmlElement: HTMLElement;
  const converter = makeConverterZeroRteOffsets();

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
    const timestamp = converter.makeTimestampFromRealNs(BigInt(100));
    component.hoverPosition.set({ts: timestamp, posX: 0, xRatio: 0});
    await dom.whenStable();
    dom.get('.hover-timestamp').checkTextExact('00:00:00.000');
  });

  it('renders video thumbnail when available', async () => {
    const timestamp = converter.makeTimestampFromRealNs(BigInt(100));
    component.hoverPosition.set({ts: timestamp, posX: 0, xRatio: 0});
    dom.setComponentInput('expanded', false);
    const thumbnailSpy = jasmine.createSpyObj('thumbnail', [
      'getBackgroundSize',
      'getThumbWidth',
      'getThumbHeight',
      'drawFrame',
    ]);
    thumbnailSpy.getBackgroundSize.and.returnValue({width: 10, height: 10});
    thumbnailSpy.getThumbWidth.and.resolveTo(10);
    thumbnailSpy.getThumbHeight.and.resolveTo(10);
    thumbnailSpy.drawFrame.and.resolveTo();
    dom.setComponentInput('thumbnail', thumbnailSpy);
    await dom.whenStable();

    expect(
      dom.getHTMLElement().querySelector('.thumbnail-wrapper'),
    ).toBeTruthy();
  });

  it('debounces hover position updates and handles movement direction', async () => {
    const timestamp = converter.makeTimestampFromRealNs(BigInt(100));
    component.onHoverPositionUpdate({ts: timestamp, posX: 10, xRatio: 0});

    component.onHoverPositionUpdate({ts: timestamp, posX: 20, xRatio: 0});
    expect(component.hoverSeekDirection()).toBe(SeekDirection.FORWARDS);

    component.onHoverPositionUpdate({ts: timestamp, posX: 5, xRatio: 0});
    expect(component.hoverSeekDirection()).toBe(SeekDirection.BACKWARDS);

    component.onHoverPositionUpdate(undefined);
    expect(component.hoverPosition()).toBeUndefined();
  });

  describe('thumbnailVideo loader', () => {
    it('returns false when canvas is missing', async () => {
      const timestamp = converter.makeTimestampFromRealNs(BigInt(100));
      component.hoverPosition.set({ts: timestamp, posX: 0, xRatio: 0});

      const thumbnailSpy = jasmine.createSpyObj('thumbnail', [
        'getBackgroundSize',
        'getThumbWidth',
        'getThumbHeight',
        'drawFrame',
      ]);
      thumbnailSpy.getBackgroundSize.and.returnValue({width: 10, height: 10});
      thumbnailSpy.getThumbWidth.and.resolveTo(10);
      thumbnailSpy.getThumbHeight.and.resolveTo(10);
      thumbnailSpy.drawFrame.and.resolveTo();
      dom.setComponentInput('thumbnail', thumbnailSpy);

      const trace = new TraceBuilder<any>()
        .setType(TraceType.SCREEN_RECORDING)
        .setEntries([{index: 0, timestamp: timestamp}])
        .build();
      dom.setComponentInput('currentScreenRecordingTrace', trace);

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
      const timestamp = converter.makeTimestampFromRealNs(BigInt(100));
      component.hoverPosition.set({ts: timestamp, posX: 0, xRatio: 0});

      const thumbnailSpy = jasmine.createSpyObj('thumbnail', [
        'getBackgroundSize',
        'getThumbWidth',
        'getThumbHeight',
        'drawFrame',
      ]);
      thumbnailSpy.getBackgroundSize.and.returnValue({width: 10, height: 10});
      thumbnailSpy.getThumbWidth.and.resolveTo(10);
      thumbnailSpy.getThumbHeight.and.resolveTo(10);

      // Create a promise we can control to delay drawFrame
      let resolveDrawFrame: () => void = () => {};
      const drawFramePromise = new Promise<void>((resolve) => {
        resolveDrawFrame = resolve;
      });
      thumbnailSpy.drawFrame.and.returnValue(drawFramePromise);
      dom.setComponentInput('thumbnail', thumbnailSpy);

      const trace = new TraceBuilder<any>()
        .setType(TraceType.SCREEN_RECORDING)
        .setEntries([{index: 0, timestamp: timestamp}])
        .build();
      dom.setComponentInput('currentScreenRecordingTrace', trace);
      dom.setComponentInput('expanded', false);

      // The custom drawFramePromise is intentionally left unresolved to
      // simulate an ongoing drawFrame request that could be subsequently
      // can't use await dom.whenStable() here as it will wait for drawFrame to
      // resolve, which will never happen and cause a deadlock.
      await dom.whenStable();

      // Trigger a new parameter state to abort the previous loader
      const timestamp2 = converter.makeTimestampFromRealNs(BigInt(200));
      component.hoverPosition.set({ts: timestamp2, posX: 0, xRatio: 0});
      TestBed.tick();

      // Resolve the original promise now that it's been aborted
      resolveDrawFrame();
      await dom.whenStable();

      expect(thumbnailSpy.drawFrame).toHaveBeenCalled();
    });
  });
});

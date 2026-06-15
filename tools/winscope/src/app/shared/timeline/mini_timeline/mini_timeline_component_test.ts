/*
 * Copyright (C) 2023 The Android Open Source Project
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

import {DragDropModule} from '@angular/cdk/drag-drop';
import {CdkMenuModule} from '@angular/cdk/menu';
import {TestBed} from '@angular/core/testing';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {KeyboardEventCode} from '@common/dom';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {TimeRange, Timestamp} from '@common/time/time';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {TimelineData} from '@ui/timeline/timeline_data';

import {Transformer} from './drawer/transformer';
import {MiniTimelineComponent} from './mini_timeline_component';
import {SliderComponent} from './slider_component';

describe('MiniTimelineComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: MiniTimelineComponent;
  let dom: DOMTestHelper<MiniTimelineComponent>;
  let timelineData: TimelineData;

  const resetButtonSelector = 'button#reset-zoom-btn';
  const zoomInSelector = '#zoom-in-btn';
  const zoomOutSelector = '#zoom-out-btn';
  const zoomControlSelector = '.zoom-control';

  const converter = makeConverterZeroRteOffsets();

  const timestamp10 = converter.makeTimestampFromRealNs(BigInt(10));
  const timestamp15 = converter.makeTimestampFromRealNs(BigInt(15));
  const timestamp16 = converter.makeTimestampFromRealNs(BigInt(16));
  const timestamp20 = converter.makeTimestampFromRealNs(BigInt(20));
  const timestamp700 = converter.makeTimestampFromRealNs(BigInt(700));
  const timestamp810 = converter.makeTimestampFromRealNs(BigInt(810));
  const timestamp1000 = converter.makeTimestampFromRealNs(BigInt(10000000));
  const timestamp1750 = converter.makeTimestampFromRealNs(BigInt(17500000));
  const timestamp2000 = converter.makeTimestampFromRealNs(BigInt(20000000));
  const timestamp3000 = converter.makeTimestampFromRealNs(BigInt(30000000));
  const timestamp4000 = converter.makeTimestampFromRealNs(BigInt(40000000));

  const position800 = TracePosition.fromTimestamp(
      converter.makeTimestampFromRealNs(BigInt(800)),
  );

  const traces =
      new TracesBuilder()
          .setTimestamps(TraceType.SURFACE_FLINGER, [timestamp10])
          .setTimestamps(TraceType.TRANSACTIONS, [timestamp10, timestamp20])
          .setTimestamps(TraceType.WINDOW_MANAGER, [timestamp20])
          .build();
  const traceSf = assertDefined(traces.getTrace(TraceType.SURFACE_FLINGER));
  const traceWm = assertDefined(traces.getTrace(TraceType.WINDOW_MANAGER));
  const traceTransactions = assertDefined(
      traces.getTrace(TraceType.TRANSACTIONS),
  );

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,
            FormsModule,
            MatButtonModule,
            MatFormFieldModule,
            MatInputModule,
            MatIconModule,
            MatSelectModule,
            MatTooltipModule,
            ReactiveFormsModule,
            DragDropModule,
            CdkMenuModule,
            MiniTimelineComponent,
            SliderComponent,
            MiniTimelineComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(MiniTimelineComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);

    timelineData = await createAndInitializeTimelineData(traces);
    dom.setComponentInput('timelineData', timelineData);
    dom.setComponentInput(
        'currentTracePosition',
        timelineData.getCurrentPosition(),
    );
    dom.setComponentInput('selectedTraces', [traceSf]);
    dom.setComponentInput('store', new InMemoryStorage());
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('redraws on resize', async () => {
    await dom.whenStable();
    const spy = spyOn(assertDefined(component.drawer), 'draw');
    expect(spy).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('resize'));
    await dom.whenStable();

    expect(spy).toHaveBeenCalled();
  });

  it('resets zoom to full time range on reset button click if initial zoom unavailable',
     async () => {
       const expectedZoomRange = new TimeRange(timestamp15, timestamp16);
       timelineData.setZoom(expectedZoomRange);
       const fullRange = timelineData.getFullTimeRange();
       const zoomRange = timelineData.getZoomRange();
       expect(zoomRange).toEqual(expectedZoomRange);
       expect(zoomRange).not.toEqual(fullRange);
       await dom.whenStable();
       await dom.findAndClick(resetButtonSelector);
       expect(timelineData.getZoomRange()).toEqual(fullRange);
     });

  it('resets zoom to initial zoom on reset button click if available',
     async () => {
       const initialZoom = new TimeRange(timestamp15, timestamp16);
       dom.setComponentInput('initialZoom', initialZoom);
       await dom.whenStable();
       expect(timelineData.getZoomRange()).toEqual(initialZoom);

       const newZoom = new TimeRange(timestamp10, timestamp16);
       timelineData.setZoom(newZoom);
       expect(timelineData.getZoomRange()).toEqual(newZoom);
       await dom.whenStable();

       await dom.findAndClick(resetButtonSelector);
       expect(timelineData.getZoomRange()).toEqual(initialZoom);
       expect(timelineData.getFullTimeRange()).not.toEqual(initialZoom);
     });

  it('show zoom controls when zoomed out', () => {
    const zoomControlDiv = dom.get(zoomControlSelector).getHTMLElement();
    expect(window.getComputedStyle(zoomControlDiv).visibility)
        .toEqual(
            'visible',
        );
    const zoomButton = dom.get(resetButtonSelector).getHTMLElement();
    expect(window.getComputedStyle(zoomButton).visibility).toBe('visible');
  });

  it('shows zoom controls when zoomed in', async () => {
    const zoom = new TimeRange(timestamp15, timestamp16);
    timelineData.setZoom(zoom);
    await dom.whenStable();

    const zoomControlDiv = dom.get(zoomControlSelector).getHTMLElement();
    expect(window.getComputedStyle(zoomControlDiv).visibility)
        .toEqual(
            'visible',
        );
    const zoomButton = dom.get(resetButtonSelector).getHTMLElement();
    expect(window.getComputedStyle(zoomButton).visibility).toBe('visible');
  });

  it('loads with initial zoom', async () => {
    const initialZoom = new TimeRange(timestamp15, timestamp16);
    dom.setComponentInput('initialZoom', initialZoom);
    await dom.whenStable();
    const timelineData = component.timelineData();
    const zoomRange = timelineData.getZoomRange();
    expect(zoomRange.from).toEqual(initialZoom.from);
    expect(zoomRange.to).toEqual(initialZoom.to);
  });

  it('updates timelineData on zoom changed', async () => {
    await dom.whenStable();
    const zoom = new TimeRange(timestamp15, timestamp16);
    component.onZoomChanged(zoom);
    await dom.whenStable();
    expect(timelineData.getZoomRange()).toBe(zoom);
  });

  it('creates an appropriately sized canvas', async () => {
    await dom.whenStable();
    const canvas = component.getCanvas();
    expect(canvas.width).toBeGreaterThan(100);
    expect(canvas.height).toBeGreaterThan(10);
  });

  it('getTracesToShow returns traces targeted by selectedTraces', async () => {
    await dom.whenStable();
    const selectedTraces = component.selectedTraces();
    const selectedTracesTypes = selectedTraces.map((trace) => trace.type);

    const tracesToShow = component.getTracesToShow();
    const tracesToShowTypes = tracesToShow.map((trace) => trace.type);

    expect(new Set(tracesToShowTypes)).toEqual(new Set(selectedTracesTypes));
  });

  it('getTracesToShow adds traces in correct order', async () => {
    dom.setComponentInput('selectedTraces', [
      traceWm,
      traceSf,
      traceTransactions,
    ]);
    await dom.whenStable();
    const tracesToShowTypes =
        component.getTracesToShow().map((trace) => trace.type);
    expect(tracesToShowTypes).toEqual([
      TraceType.TRANSACTIONS,
      TraceType.WINDOW_MANAGER,
      TraceType.SURFACE_FLINGER,
    ]);
  });

  it('updates zoom when slider moved', async () => {
    await dom.whenStable();
    const initialZoom = new TimeRange(timestamp15, timestamp16);
    component.onZoomChanged(initialZoom);
    await dom.whenStable();

    const slider = dom.get('.slider .handle');
    const sliderEl = slider.getHTMLElement();
    expect(window.getComputedStyle(sliderEl).visibility).toBe('visible');

    await slider.dragElement(100, 8);
    const finalZoom = timelineData.getZoomRange();
    expect(finalZoom).not.toBe(initialZoom);
  });

  it('zooms in/out with buttons', async () => {
    await initializeTraces();

    const initialZoom = new TimeRange(timestamp700, timestamp810);
    component.onZoomChanged(initialZoom);
    dom.setComponentInput('currentTracePosition', position800);
    await dom.whenStable();

    await dom.findAndClick(zoomInSelector);
    const zoomedIn = timelineData.getZoomRange();
    checkZoomDifference(initialZoom, zoomedIn);

    await dom.findAndClick(zoomOutSelector);
    const zoomedOut = timelineData.getZoomRange();
    checkZoomDifference(zoomedOut, zoomedIn);
  });

  it('cannot zoom out past full range', async () => {
    await initializeTraces();

    const initialZoom = new TimeRange(timestamp10, timestamp1000);
    component.onZoomChanged(initialZoom);

    timelineData.setPosition(position800);
    await dom.whenStable();

    await dom.findAndClick(zoomOutSelector);
    let finalZoom = timelineData.getZoomRange();
    expect(finalZoom.startNs).toEqual(initialZoom.startNs);
    expect(finalZoom.endNs).toEqual(initialZoom.endNs);

    setCanvasZeroXOffset();
    await zoomOutByScrollWheel();
    finalZoom = timelineData.getZoomRange();
    expect(finalZoom.startNs).toEqual(initialZoom.startNs);
    expect(finalZoom.endNs).toEqual(initialZoom.endNs);
  });

  it('zooms in/out with scroll wheel', async () => {
    await initializeTraces();
    let initialZoom = new TimeRange(timestamp10, timestamp1000);
    component.onZoomChanged(initialZoom);
    await dom.whenStable();
    setCanvasZeroXOffset();

    for (let i = 0; i < 10; i++) {
      await zoomInByScrollWheel();
      const finalZoom = timelineData.getZoomRange();
      checkZoomDifference(initialZoom, finalZoom);
      initialZoom = finalZoom;
    }

    for (let i = 0; i < 9; i++) {
      await zoomOutByScrollWheel();
      const finalZoom = timelineData.getZoomRange();
      checkZoomDifference(finalZoom, initialZoom);
      initialZoom = finalZoom;
    }
  });

  it('applies expanded timeline scroll wheel event', async () => {
    await initializeTraces();

    const initialZoom = new TimeRange(timestamp10, timestamp1000);
    component.onZoomChanged(initialZoom);
    await dom.whenStable();

    dom.setComponentInput('expandedTimelineScrollEvent', {
      deltaY: -200,
      deltaX: 0,
      x: 10,  // scrolling on pos
      target: component.getCanvas(),
    } as unknown as WheelEvent);
    await dom.whenStable();

    const finalZoom = timelineData.getZoomRange();
    checkZoomDifference(initialZoom, finalZoom);
  });

  it('opens context menu', async () => {
    await dom.whenStable();
    expect(dom.findInDocument('.context-menu')).toBeUndefined();

    await openContextMenu(component);
    const options = getContextMenuItems();
    expect(options.length).toBe(2);
  });

  it('adds bookmark', async () => {
    await dom.whenStable();
    spyOnProperty(component.getCanvas(), 'width').and.returnValue(1732);
    const spy = spyOn(component.onToggleBookmark, 'emit');

    await openContextMenu(component);
    const options = getContextMenuItems();
    options[0].checkText('Add bookmark');

    await options[0].click();
    expect(spy).toHaveBeenCalledWith({
      range: new TimeRange(timestamp10, timestamp10),
      rangeContainsBookmark: false,
    });
  });

  it('removes bookmark', async () => {
    dom.setComponentInput('bookmarks', [timestamp10]);
    await dom.whenStable();
    spyOnProperty(component.getCanvas(), 'width').and.returnValue(1732);
    const spy = spyOn(component.onToggleBookmark, 'emit');

    await openContextMenu(component);
    const options = getContextMenuItems();
    options[0].checkText('Remove bookmark');

    await options[0].click();
    expect(spy).toHaveBeenCalledWith({
      range: new TimeRange(timestamp10, timestamp10),
      rangeContainsBookmark: true,
    });
  });

  it('removes all bookmarks', async () => {
    dom.setComponentInput('bookmarks', [timestamp10, timestamp1000]);
    await dom.whenStable();
    const spy = spyOn(component.onRemoveAllBookmarks, 'emit');

    await openContextMenu(component);
    const options = getContextMenuItems();
    options[1].checkText('Remove all bookmarks');

    await options[1].click();
    expect(spy).toHaveBeenCalled();
  });

  it('zooms in/out on KeyW/KeyS press', async () => {
    await initializeTracesForWASDZoom();

    const initialZoom = new TimeRange(timestamp1000, timestamp2000);
    dom.setComponentInput('initialZoom', initialZoom);
    await dom.whenStable();

    await zoomInByKeyW();
    const zoomedIn = timelineData.getZoomRange();
    checkZoomDifference(initialZoom, zoomedIn);

    await zoomOutByKeyS();
    const zoomedOut = timelineData.getZoomRange();
    checkZoomDifference(zoomedOut, zoomedIn);
  });

  it('moves right/left on KeyD/KeyA press', async () => {
    await initializeTracesForWASDZoom();

    const initialZoom = new TimeRange(timestamp1000, timestamp2000);
    dom.setComponentInput('initialZoom', initialZoom);
    await dom.whenStable();

    while (timelineData.getZoomRange().to !== timestamp4000) {
      await dom.dispatchEventInDocument(
          new KeyboardEvent('keydown', {code: KeyboardEventCode.D}),
      );
      const zoomRange = timelineData.getZoomRange();
      const increase = zoomRange.startNs - initialZoom.startNs;
      expect(increase).toBeGreaterThan(0);
      expect(zoomRange.endNs).toEqual(initialZoom.endNs + increase);
    }

    // cannot move past end of trace
    const finalZoom = timelineData.getZoomRange();
    await dom.dispatchEventInDocument(
        new KeyboardEvent('keydown', {code: KeyboardEventCode.D}),
    );
    expect(timelineData.getZoomRange()).toEqual(finalZoom);

    while (timelineData.getZoomRange().from !== timestamp1000) {
      await dom.dispatchEventInDocument(
          new KeyboardEvent('keydown', {code: KeyboardEventCode.A}),
      );
      const zoomRange = timelineData.getZoomRange();
      const decrease = finalZoom.startNs - zoomRange.startNs;
      expect(decrease).toBeGreaterThan(0);
      expect(zoomRange.endNs).toEqual(finalZoom.endNs - decrease);
    }

    // cannot move before start of trace
    await dom.dispatchEventInDocument(
        new KeyboardEvent('keydown', {code: KeyboardEventCode.A}),
    );
    expect(timelineData.getZoomRange()).toEqual(initialZoom);
  });

  it('zooms in/out on mouse position if within current range', async () => {
    await initializeTracesForWASDZoom();
    const initialZoom = new TimeRange(timestamp1000, timestamp4000);
    dom.setComponentInput('initialZoom', initialZoom);
    dom.setComponentInput(
        'currentTracePosition',
        TracePosition.fromTimestamp(timestamp2000),
    );
    // fix width to timeline regardless of browser window size, so that test
    // timestamps are correctly calibrated for usable range
    dom.get('#mini-timeline-wrapper').getHTMLElement().style.minWidth =
        '1000px';
    dom.get('#mini-timeline-wrapper').getHTMLElement().style.maxWidth =
        '1000px';
    await dom.whenStable();

    const drawer = assertDefined(component.drawer);
    const usableRange = drawer.getUsableRange();
    await dispatchMouseMoveToCanvas(
        (usableRange.to - usableRange.from) * 0.25 + drawer.getPadding().left,
    );

    const fullRangeQuarterTimestamp = timestamp1750;
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        zoomInByKeyW,
        zoomOutByKeyS,
    );

    setCanvasZeroXOffset();
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        zoomInByScrollWheel,
        zoomOutByScrollWheel,
    );
  });

  it('zooms in/out on current position if within current range and mouse position not available',
     async () => {
       await initializeTracesForWASDZoom();
       const initialZoom = new TimeRange(timestamp1000, timestamp4000);
       dom.setComponentInput('initialZoom', initialZoom);
       dom.setComponentInput(
           'currentTracePosition',
           TracePosition.fromTimestamp(timestamp1750),
       );
       await dom.whenStable();

       const fullRangeQuarterTimestamp = timestamp1750;
       await checkZoomOnTimestamp(
           fullRangeQuarterTimestamp,
           BigInt(1),
           BigInt(4),
           zoomInByKeyW,
           zoomOutByKeyS,
       );

       const zoomInButton = dom.get(zoomInSelector);
       const zoomOutButton = dom.get(zoomOutSelector);
       await checkZoomOnTimestamp(
           fullRangeQuarterTimestamp,
           BigInt(1),
           BigInt(4),
           async () => {
             await zoomInButton.click();
           },
           async () => {
             await zoomOutButton.click();
           },
       );
     });

  it('zooms in/out on current position after mouse leaves canvas', async () => {
    await initializeTracesForWASDZoom();
    const initialZoom = new TimeRange(timestamp1000, timestamp4000);
    dom.setComponentInput('initialZoom', initialZoom);
    dom.setComponentInput(
        'currentTracePosition',
        TracePosition.fromTimestamp(timestamp1750),
    );
    await dom.whenStable();

    const drawer = assertDefined(component.drawer);
    const usableRange = drawer.getUsableRange();
    await dispatchMouseMoveToCanvas((usableRange.to - usableRange.from) * 0.5);
    await dispatchMouseLeaveToCanvas();

    const fullRangeQuarterTimestamp = timestamp1750;
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        zoomInByKeyW,
        zoomOutByKeyS,
    );

    const zoomInButton = dom.get(zoomInSelector);
    const zoomOutButton = dom.get(zoomOutSelector);
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        async () => {
          await zoomInButton.click();
        },
        async () => {
          await zoomOutButton.click();
        },
    );
  });

  it('zooms in/out on middle of slider bar if current position out of range and mouse position not available',
     async () => {
       await initializeTracesForWASDZoom();
       const initialZoom = new TimeRange(timestamp2000, timestamp4000);
       dom.setComponentInput('initialZoom', initialZoom);
       dom.setComponentInput(
           'currentTracePosition',
           TracePosition.fromTimestamp(timestamp1750),
       );
       await dom.whenStable();

       const fullRangeMiddleTimestamp = timestamp3000;
       await checkZoomOnTimestamp(
           fullRangeMiddleTimestamp,
           BigInt(1),
           BigInt(2),
           zoomInByKeyW,
           zoomOutByKeyS,
       );

       setCanvasZeroXOffset();
       await checkZoomOnTimestamp(
           fullRangeMiddleTimestamp,
           BigInt(1),
           BigInt(2),
           zoomInByScrollWheel,
           zoomOutByScrollWheel,
       );

       const zoomInButton = dom.get(zoomInSelector);
       const zoomOutButton = dom.get(zoomOutSelector);
       await checkZoomOnTimestamp(
           fullRangeMiddleTimestamp,
           BigInt(1),
           BigInt(2),
           async () => {
             await zoomInButton.click();
           },
           async () => {
             await zoomOutButton.click();
           },
       );
     });

  it('zooms in/out on mouse position from expanded timeline', async () => {
    await initializeTracesForWASDZoom();
    const initialZoom = new TimeRange(timestamp1000, timestamp4000);
    dom.setComponentInput('initialZoom', initialZoom);
    await dom.whenStable();

    dom.setComponentInput(
        'currentTracePosition',
        TracePosition.fromTimestamp(timestamp2000),
    );
    dom.setComponentInput('expandedTimelineMouseXRatio', 0.25);
    await dom.whenStable();

    const fullRangeQuarterTimestamp = timestamp1750;
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        zoomInByKeyW,
        zoomOutByKeyS,
        10,
    );

    setCanvasZeroXOffset();
    await checkZoomOnTimestamp(
        fullRangeQuarterTimestamp,
        BigInt(1),
        BigInt(4),
        zoomInByScrollWheel,
        zoomOutByScrollWheel,
        10,
    );
  });

  it('draws hover timestamp for mouse position from expanded timeline',
     async () => {
       await initializeTracesForWASDZoom();
       const initialZoom = new TimeRange(timestamp1000, timestamp4000);
       dom.setComponentInput('initialZoom', initialZoom);
       dom.setComponentInput(
           'currentTracePosition',
           TracePosition.fromTimestamp(timestamp2000),
       );
       await dom.whenStable();

       const drawer = assertDefined(component.drawer);
       const spy = spyOn(drawer, 'updateHover');
       const ratio = 0.25;
       dom.setComponentInput('expandedTimelineMouseXRatio', ratio);
       await dom.whenStable();
       expect(spy).toHaveBeenCalledOnceWith(
           {x: ratio * drawer.getWidth(), y: 0});
     });

  it('emits hover position update', async () => {
    await initializeTracesForWASDZoom();
    const initialZoom = new TimeRange(timestamp1000, timestamp4000);
    dom.setComponentInput('initialZoom', initialZoom);
    dom.setComponentInput(
        'currentTracePosition',
        TracePosition.fromTimestamp(timestamp2000),
    );
    await dom.whenStable();

    const miniTimelineElement = component.miniTimelineWrapper().nativeElement;
    const spy = spyOn(component.onHoverPositionUpdate, 'emit');

    const xRatio = 0.1;
    const offsetX = xRatio * miniTimelineElement.clientWidth;
    const hoverTs = new Transformer(
                        timelineData.getZoomRange(),
                        assertDefined(component.drawer).getUsableRange(),
                        timelineData.getTimestampConverter(),
                        )
                        .untransform(offsetX);

    await dispatchMouseMoveToCanvas(offsetX);
    expect(spy).toHaveBeenCalledTimes(1);
    const args = assertDefined(spy.calls.mostRecent().args[0]);
    expect(args.posX).toBeCloseTo(
        offsetX + miniTimelineElement.offsetLeft,
        0.001,
    );
    expect(args.ts).toEqual(hoverTs);
    expect(args.xRatio).toBeCloseTo(xRatio, 0.001);

    spy.calls.reset();
    await dispatchMouseLeaveToCanvas();
    expect(spy).toHaveBeenCalledOnceWith(undefined);
  });

  it('shows help button tooltip', async () => {
    await dom.whenStable();
    await dom.get('#help-btn').checkTooltip(component.miniTimelineHelpTooltip);
  });

  async function createAndInitializeTimelineData(traces: Traces) {
    timelineData = new TimelineData();
    await timelineData.initialize(traces, undefined, converter);
    return timelineData;
  }

  async function initializeTraces() {
    const traces = new TracesBuilder()
                       .setTimestamps(TraceType.SURFACE_FLINGER, [timestamp10])
                       .setTimestamps(TraceType.WINDOW_MANAGER, [timestamp1000])
                       .build();
    dom.setComponentInput(
        'timelineData',
        await createAndInitializeTimelineData(traces),
    );
    await dom.whenStable();
  }

  async function initializeTracesForWASDZoom() {
    const traces = new TracesBuilder()
                       .setTimestamps(
                           TraceType.SURFACE_FLINGER,
                           [
                             timestamp1000,
                             timestamp2000,
                             timestamp4000,
                           ])
                       .build();
    dom.setComponentInput(
        'timelineData',
        await createAndInitializeTimelineData(traces),
    );
  }

  function checkZoomDifference(
      biggerRange: TimeRange,
      smallerRange: TimeRange,
  ) {
    expect(biggerRange).not.toBe(smallerRange);
    expect(smallerRange.startNs)
        .toBeGreaterThanOrEqual(
            Number(biggerRange.startNs),
        );
    expect(smallerRange.endNs).toBeLessThanOrEqual(Number(biggerRange.endNs));
  }

  async function zoomInByKeyW() {
    await dom.dispatchEventInDocument(
        new KeyboardEvent('keydown', {code: KeyboardEventCode.W}),
    );
  }

  async function zoomOutByKeyS() {
    await dom.dispatchEventInDocument(
        new KeyboardEvent('keydown', {code: KeyboardEventCode.S}),
    );
  }

  async function zoomInByScrollWheel() {
    const wheelEvent = new WheelEvent('wheel');
    spyOnProperty(wheelEvent, 'x').and.returnValue(10);
    spyOnProperty(wheelEvent, 'deltaY').and.returnValue(-200);
    await zoomByScroll(wheelEvent);
  }

  async function zoomOutByScrollWheel() {
    const wheelEvent = new WheelEvent('wheel');
    spyOnProperty(wheelEvent, 'y').and.returnValue(10);
    spyOnProperty(wheelEvent, 'deltaY').and.returnValue(200);
    await zoomByScroll(wheelEvent);
  }

  async function zoomByScroll(wheelEvent: WheelEvent) {
    const spy = spyOn(wheelEvent, 'preventDefault').and.callThrough();
    spyOnProperty(wheelEvent, 'deltaX').and.returnValue(0);

    const canvas = component.getCanvas();
    spyOnProperty(wheelEvent, 'target').and.returnValue(canvas);

    await dom.dispatchEvent(wheelEvent);
    expect(spy).toHaveBeenCalledTimes(1);
  }

  function getContextMenuItems(): Array<DOMTestHelper<MiniTimelineComponent>> {
    return dom.getInDocument('.context-menu')?.findAll('.context-menu-item');
  }

  async function checkZoomOnTimestamp(
      zoomOnTimestamp: Timestamp,
      ratioNom: bigint,
      ratioDenom: bigint,
      zoomInAction: () => Promise<void>,
      zoomOutAction: () => Promise<void>,
      scaleFactor = 1,
  ) {
    let currentZoom = timelineData.getZoomRange();
    for (let i = 0; i < 5; i++) {
      await zoomInAction();

      const zoomedIn = timelineData.getZoomRange();
      checkZoomDifference(currentZoom, zoomedIn);
      currentZoom = zoomedIn;

      const zoomedInTimestamp = zoomedIn.from.add(
          (zoomedIn.to.minus(zoomedIn.startNs).getValueNs() * ratioNom) /
              ratioDenom,
      );
      expect(
          Math.abs(Number(zoomedInTimestamp.minus(zoomOnTimestamp))),
          )
          .toBeLessThanOrEqual(5000 * scaleFactor);
    }
    for (let i = 0; i < 4; i++) {
      await zoomOutAction();

      const zoomedOut = timelineData.getZoomRange();
      checkZoomDifference(zoomedOut, currentZoom);
      currentZoom = zoomedOut;

      const zoomedOutTimestamp = zoomedOut.from.add(
          (zoomedOut.to.minus(zoomedOut.startNs).getValueNs() * ratioNom) /
              ratioDenom,
      );
      expect(
          Math.abs(Number(zoomedOutTimestamp.minus(zoomOnTimestamp))),
          )
          .toBeLessThanOrEqual(5000 * scaleFactor);
    }
  }

  async function openContextMenu(miniTimelineComponent: MiniTimelineComponent) {
    miniTimelineComponent.getCanvas().dispatchEvent(
        new MouseEvent('contextmenu'));
    await dom.whenStable();
  }

  function setCanvasZeroXOffset() {
    const canvas = component.getCanvas();
    spyOnProperty(canvas, 'offsetLeft').and.returnValue(0);
  }

  async function dispatchMouseMoveToCanvas(offsetX: number) {
    const canvas = component.getCanvas();
    const mouseMoveEvent = new MouseEvent('mousemove');
    Object.defineProperty(mouseMoveEvent, 'target', {value: canvas});
    Object.defineProperty(mouseMoveEvent, 'offsetX', {
      value: offsetX,
    });
    await canvas.dispatchEvent(mouseMoveEvent);
  }

  async function dispatchMouseLeaveToCanvas() {
    component.getCanvas().dispatchEvent(new MouseEvent('mouseleave'));
    await dom.whenStable();
  }
});

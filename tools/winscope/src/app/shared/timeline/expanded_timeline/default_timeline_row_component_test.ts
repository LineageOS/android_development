/*
 * Copyright (C) 2022 The Android Open Source Project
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
import {Rect} from '@common/geometry/rect';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {waitToBeCalled} from '@common/testing/spy_utils';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {TimeRange} from '@common/time/time';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';

import {DefaultTimelineRowComponent} from './default_timeline_row_component';

describe('DefaultTimelineRowComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const converter = makeConverterZeroRteOffsets();

  let component: DefaultTimelineRowComponent;
  let dom: DOMTestHelper<DefaultTimelineRowComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            FormsModule,
            MatButtonModule,
            MatFormFieldModule,
            MatInputModule,
            MatIconModule,
            MatSelectModule,
            MatTooltipModule,
            ReactiveFormsModule,
            NoopAnimationsModule,
            DragDropModule,
            DefaultTimelineRowComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(DefaultTimelineRowComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('can draw entries', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    const drawRectSpy = spyOn(
                            component.canvasDrawer,
                            'drawRect',
                            )
                            .and.callThrough();
    await dom.whenStable();

    const rectHeight = component.canvasDrawer.getScaledCanvasHeight();
    const rectWidth = rectHeight;
    const alpha = 0.2;

    const canvasWidth =
        component.canvasDrawer.getScaledCanvasWidth() - rectWidth;

    const color = component.color();

    expect(drawRectSpy).toHaveBeenCalledTimes(4);
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(0, 0, rectWidth, rectHeight),
            color,
            alpha,
        );
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(
                Math.floor((canvasWidth * 2) / 100), 0, rectWidth, rectHeight),
            color,
            alpha,
        );
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(
                Math.floor((canvasWidth * 5) / 100), 0, rectWidth, rectHeight),
            color,
            alpha,
        );
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(
                Math.floor((canvasWidth * 60) / 100), 0, rectWidth, rectHeight),
            color,
            alpha,
        );
  });

  it('can draw entries zoomed in', async () => {
    setTraceAndSelectionRange(BigInt(60), BigInt(85));
    const drawRectSpy = spyOn(component.canvasDrawer, 'drawRect');
    await dom.whenStable();

    const rectHeight = component.canvasDrawer.getScaledCanvasHeight();
    const rectWidth = rectHeight;
    const alpha = 0.2;

    const canvasWidth =
        component.canvasDrawer.getScaledCanvasWidth() - rectWidth;

    expect(drawRectSpy).toHaveBeenCalledTimes(1);
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(
                Math.floor((canvasWidth * 10) / 25), 0, rectWidth, rectHeight),
            component.color(),
            alpha,
        );
  });

  it('can draw hovering entry', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    await dom.whenStable();
    await dom.whenRenderingDone();

    const drawRectSpy = spyOn(
                            component.canvasDrawer,
                            'drawRect',
                            )
                            .and.callThrough();
    const drawRectBorderSpy = spyOn(
                                  component.canvasDrawer,
                                  'drawRectBorder',
                                  )
                                  .and.callThrough();

    const event = new MouseEvent('mousemove');
    spyOnProperty(event, 'offsetX').and.returnValue(5);
    spyOnProperty(event, 'offsetY')
        .and.returnValue(
            component.canvasDrawer.getScaledCanvasHeight() / 2,
        );
    component.getCanvas().dispatchEvent(event);

    const rectHeight = component.canvasDrawer.getScaledCanvasHeight();
    const rectWidth = rectHeight;

    expect(assertDefined(component.hoveringEntry()).getValueNs())
        .toBe(
            BigInt(10),
        );
    expect(drawRectSpy).toHaveBeenCalledTimes(1);
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            new Rect(0, 0, rectWidth, rectHeight),
            component.color(),
            1.0,
        );

    expect(drawRectBorderSpy).toHaveBeenCalledTimes(1);
    expect(drawRectBorderSpy)
        .toHaveBeenCalledWith(
            new Rect(0, 0, rectWidth, rectHeight),
        );

    await dom.whenStable();
  });

  it('can draw correct entry on click of first entry', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    await dom.whenStable();
    // 9 rect draws - 4 entry rects present + 4 for redraw + 1 for selected
    // entry
    await drawCorrectEntryOnClick(0, BigInt(10), 9);
  });

  it('can draw correct entry on click of middle entry', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    await dom.whenStable();

    const canvasWidth = Math.floor(
        component.canvasDrawer.getScaledCanvasWidth() -
            component.canvasDrawer.getScaledCanvasHeight(),
    );
    const entryPos = Math.floor((canvasWidth * 5) / 100);

    // 9 rect draws - 4 entry rects present + 4 for redraw + 1 for selected
    // entry
    await drawCorrectEntryOnClick(entryPos, BigInt(15), 9);
  });

  it('can draw correct entry on click when timeline zoomed in near start',
     async () => {
       setTraceAndSelectionRange(BigInt(10), BigInt(15));
       await dom.whenStable();

       const canvasWidth = Math.floor(
           component.canvasDrawer.getScaledCanvasWidth() -
               component.canvasDrawer.getScaledCanvasHeight(),
       );
       const entryPos = Math.floor((canvasWidth * 2) / 5);

       // 7 rect draws - 3 entry rects present + 3 for redraw + 1 for selected
       // entry
       await drawCorrectEntryOnClick(entryPos, BigInt(12), 7);
     });

  it('can draw correct entry on click when timeline zoomed in near end',
     async () => {
       setTraceAndSelectionRange(BigInt(60), BigInt(80));
       await dom.whenStable();

       const canvasWidth = Math.floor(
           component.canvasDrawer.getScaledCanvasWidth() -
               component.canvasDrawer.getScaledCanvasHeight(),
       );
       const entryPos = Math.floor((canvasWidth * 10) / 20);

       // 3 rect draws - 1 entry rects present + 1 for redraw + 1 for selected
       // entry
       await drawCorrectEntryOnClick(entryPos, BigInt(70), 3);
     });

  it('emits scroll event', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    await dom.whenStable();
    const spy = spyOn(component.onScrollEvent, 'emit');
    await dom.dispatchEvent(new WheelEvent('wheel'));
    expect(spy).toHaveBeenCalled();
  });

  it('tracks mouse position', async () => {
    setTraceAndSelectionRange(BigInt(10), BigInt(110));
    await dom.whenStable();

    const spy = spyOn(component.onMouseXRatioUpdate, 'emit');
    const canvas = component.canvasRef().nativeElement;

    const mouseMoveEvent = new MouseEvent('mousemove');
    Object.defineProperty(mouseMoveEvent, 'target', {value: canvas});
    Object.defineProperty(mouseMoveEvent, 'offsetX', {value: 100});
    canvas.dispatchEvent(mouseMoveEvent);
    await dom.whenStable();

    expect(spy).toHaveBeenCalledWith(100 / canvas.offsetWidth);

    const mouseLeaveEvent = new MouseEvent('mouseleave');
    canvas.dispatchEvent(mouseLeaveEvent);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledWith(undefined);
  });

  function setTraceAndSelectionRange(low: bigint, high: bigint) {
    dom.setComponentInput(
        'trace',
        new TraceBuilder<{}>()
            .setType(TraceType.TRANSITION)
            .setEntries([{}, {}, {}, {}])
            .setTimestamps([
              converter.makeTimestampFromRealNs(BigInt(10)),
              converter.makeTimestampFromRealNs(BigInt(12)),
              converter.makeTimestampFromRealNs(BigInt(15)),
              converter.makeTimestampFromRealNs(BigInt(70)),
            ])
            .build(),
    );
    dom.setComponentInput(
        'selectionRange',
        new TimeRange(
            converter.makeTimestampFromRealNs(low),
            converter.makeTimestampFromRealNs(high),
            ),
    );
    dom.setComponentInput('timestampConverter', converter);
  }

  async function drawCorrectEntryOnClick(
      xPos: number,
      expectedTimestampNs: bigint,
      rectSpyCalls: number,
  ) {
    const drawRectSpy = spyOn(component.canvasDrawer, 'drawRect');
    const drawRectBorderSpy = spyOn(component.canvasDrawer, 'drawRectBorder');

    const waitPromises = [
      waitToBeCalled(drawRectSpy, rectSpyCalls),
      waitToBeCalled(drawRectBorderSpy, 1),
    ];

    const event = new MouseEvent('mousedown');
    spyOnProperty(event, 'offsetX').and.returnValue(xPos + 1);
    spyOnProperty(event, 'offsetY')
        .and.returnValue(
            component.canvasDrawer.getScaledCanvasHeight() / 2,
        );
    component.getCanvas().dispatchEvent(event);
    await dom.whenStable();

    await Promise.all(waitPromises);

    expect(
        assertDefined(component.selectedEntry()).getTimestamp().getValueNs(),
        )
        .toBe(expectedTimestampNs);

    const rectHeight = component.canvasDrawer.getScaledCanvasHeight() - 2;
    const rectWidth = rectHeight;

    const expectedRect = new Rect(xPos + 1, 1, rectWidth, rectHeight);

    expect(drawRectSpy).toHaveBeenCalledTimes(rectSpyCalls);
    expect(drawRectSpy)
        .toHaveBeenCalledWith(
            expectedRect,
            component.color(),
            1.0,
        );

    expect(drawRectBorderSpy).toHaveBeenCalledTimes(1);
    expect(drawRectBorderSpy).toHaveBeenCalledWith(expectedRect);
  }
});

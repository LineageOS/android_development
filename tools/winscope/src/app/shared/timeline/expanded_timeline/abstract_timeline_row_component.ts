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

import {
  computed,
  Directive,
  ElementRef,
  input,
  model,
  ModelSignal,
  output,
  Signal,
  viewChild,
} from '@angular/core';
import {assertDefined} from '@common/assert';
import {Point} from '@common/geometry/point';
import {TimeRange} from '@common/time/time';
import {ComponentTimestampConverter} from '@common/time/timestamp_converter';
import {Trace, TraceEntry} from '@trace_api/trace';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';

import {CanvasDrawer} from './canvas_drawer';

const CANVAS: string = 'canvas';
const WRAPPER: string = 'wrapper';

/**
 * An abstract component for a single row in the expanded timeline view.
 */
@Directive({
  host: {
    '(wheel)': 'onScroll($event)',
  },
})
export abstract class AbstractTimelineRowComponent<T> {
  readonly timestampConverter = input.required<ComponentTimestampConverter>();
  readonly selectionRange = input.required<TimeRange>();
  readonly trace = input.required<Trace<T>>();
  readonly color = input<string>('#AF5CF7');
  readonly isActive = input<boolean>(false);

  readonly selectedEntry: ModelSignal<TraceEntry<T> | undefined> =
    model<TraceEntry<T>>();

  readonly onScrollEvent = output<WheelEvent>();
  readonly onTraceClicked = output<Trace<unknown>>();
  readonly onTracePositionUpdate = output<TracePosition>();
  readonly onMouseXRatioUpdate = output<number | undefined>();

  readonly canvasRef =
    viewChild.required<ElementRef<HTMLCanvasElement>>(CANVAS);
  readonly wrapperRef = viewChild.required<ElementRef>(WRAPPER);

  readonly backgroundColor: Signal<string | undefined> = computed(() => {
    if (this.isActive()) {
      return 'var(--selected-element-color)';
    }
    if (this.trace().type === TraceType.SEARCH) {
      return 'var(--search-background-color)';
    }
    return undefined;
  });

  canvasDrawer = new CanvasDrawer();
  protected viewInitialized = false;
  private observer = new ResizeObserver(() => this.initializeCanvas());

  getCanvas(): HTMLCanvasElement {
    return this.canvasRef().nativeElement;
  }

  ngAfterViewInit() {
    this.observer.observe(this.wrapperRef().nativeElement);
    this.initializeCanvas();
  }

  ngOnChanges() {
    if (this.viewInitialized) {
      this.redraw();
    }
  }

  ngOnDestroy() {
    this.observer.disconnect();
  }

  initializeCanvas() {
    const canvas = this.getCanvas();

    // Reset any size before computing new size to avoid it interfering with
    // size computations
    canvas.width = 0;
    canvas.height = 0;
    canvas.style.width = 'auto';
    canvas.style.height = 'auto';

    const htmlElement = this.wrapperRef().nativeElement;

    const computedStyle = getComputedStyle(htmlElement);
    const width = htmlElement.offsetWidth;
    const height =
      htmlElement.offsetHeight -
      // tslint:disable-next-line:ban
      parseFloat(computedStyle.paddingTop) -
      // tslint:disable-next-line:ban
      parseFloat(computedStyle.paddingBottom);

    const HiPPIwidth = window.devicePixelRatio * width;
    const HiPPIheight = window.devicePixelRatio * height;

    canvas.width = HiPPIwidth;
    canvas.height = HiPPIheight;
    canvas.style.width = '100%';
    canvas.style.height = '100%';

    // ensure all drawing operations are scaled
    if (window.devicePixelRatio !== 1) {
      const context = assertDefined(canvas.getContext('2d'));
      context.scale(window.devicePixelRatio, window.devicePixelRatio);
    }

    this.canvasDrawer.setCanvas(canvas);
    this.redraw();

    canvas.addEventListener('mousemove', (event: MouseEvent) => {
      this.handleMouseMove(event);
    });
    canvas.addEventListener('mousedown', (event: MouseEvent) => {
      this.handleMouseDown(event);
    });
    canvas.addEventListener('mouseout', (event: MouseEvent) => {
      this.handleMouseOut(event);
    });

    this.viewInitialized = true;
  }

  handleMouseDown(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const mousePoint = {
      x: e.offsetX,
      y: e.offsetY,
    };

    const entry = this.getEntryAt(mousePoint);
    const selectedEntry = this.selectedEntry();
    // Revisit: This can probably get made better by getting the transition and
    // checking both the end and start timestamps match
    if (entry && entry !== selectedEntry) {
      this.redraw();
      this.selectedEntry.set(entry);
      this.onTracePositionUpdate.emit(TracePosition.fromTraceEntry(entry));
    } else if (!entry) {
      this.onTraceClicked.emit(this.trace());
    }
  }

  handleMouseMove(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const mousePoint = {
      x: e.offsetX,
      y: e.offsetY,
    };

    this.onHover(mousePoint);
  }

  onScroll(event: WheelEvent) {
    event.preventDefault();
    this.onScrollEvent.emit(event);
  }

  onTimelineClick(event: MouseEvent) {
    if ((event.target as HTMLElement).id === 'canvas') {
      return;
    }
    this.onTraceClicked.emit(this.trace());
  }

  trackMousePos(event: MouseEvent) {
    const canvas = event.target as HTMLCanvasElement;
    this.onMouseXRatioUpdate.emit(event.offsetX / canvas.offsetWidth);
  }

  onMouseLeave(_: MouseEvent) {
    this.onMouseXRatioUpdate.emit(undefined);
  }

  protected redraw() {
    this.canvasDrawer.clear();
    this.drawTimeline();
  }

  abstract drawTimeline(): void;
  protected abstract getEntryAt(mousePoint: Point): TraceEntry<T> | undefined;
  protected abstract onHover(mousePoint: Point): void;
  protected abstract handleMouseOut(e: MouseEvent): void;
}

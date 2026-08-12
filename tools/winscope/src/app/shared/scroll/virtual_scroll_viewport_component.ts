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
  ChangeDetectionStrategy,
  Component,
  Directive,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  NgZone,
  output,
  signal,
  Signal,
  viewChild,
} from '@angular/core';
import {fromEvent, Observable, ReplaySubject, Subject} from 'rxjs';
import {debounceTime, map, takeUntil} from 'rxjs/operators';

interface VirtualScrollViewportHost {
  updateHeight(index: number, elementRef: ElementRef<HTMLElement>): void;
}

const HOST = new InjectionToken<VirtualScrollViewportHost>(
  'VirtualScrollViewportHost',
);

const CONTENT_WRAPPER: string = 'contentWrapper';
const SPACER: string = 'spacer';
const MAX_PHYSICAL_SCROLL_HEIGHT: number = 10000000;

function nextAnimationFrame(): Promise<DOMHighResTimeStamp> {
  return new Promise((resolve) => window.requestAnimationFrame(resolve));
}

export interface HeightPredictor {
  predict(index: number): number;
}

export interface RenderedRange {
  start: number;
  end: number;
}

@Directive({
  selector: '[virtualRow]',
  exportAs: 'virtualRow',
})
export class VirtualRow {
  private readonly host = inject(HOST);

  constructor(private readonly elementRef: ElementRef<HTMLElement>) {}

  readonly rowIndex = input<number>();

  ngAfterViewChecked() {
    const rowIndex = this.rowIndex();
    if (rowIndex !== undefined) {
      this.host.updateHeight(rowIndex, this.elementRef);
    }
  }
}

@Component({
  selector: 'virtual-scroll-viewport',
  standalone: true,
  providers: [{provide: HOST, useExisting: VirtualScrollViewportComponent}],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './virtual_scroll_viewport_component.ng.html',
  styleUrls: ['virtual_scroll_viewport_component.scss'],
  host: {
    '(window:resize)': 'onWindowResize()',
  },
})
export class VirtualScrollViewportComponent {
  private readonly destroyed = new ReplaySubject<void>(1);
  private readonly resizeObserver: ResizeObserver;
  private readonly scrolled: Observable<number>;
  private readonly measuredHeights = new Set<number>();

  private anchorIndex?: number;
  private heights: number[] = [];
  private isScrolling = false;
  private targetScrollTop = 0;
  private heightsDirty = true;
  private previousItemCount = -1;
  private lastViewportWidth?: number;

  readonly visibleRange = signal<RenderedRange>({start: 0, end: 0});

  readonly itemCount = input<number>(0);
  readonly heightPredictor = input.required<HeightPredictor>();

  readonly visibleRangeChanged = output<RenderedRange>();

  readonly contentWrapper: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>(CONTENT_WRAPPER);

  // Spacer used to set the scrolling container height such that the scrollbar
  // can be used over all contents
  readonly spacer: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>(SPACER);

  constructor(
    readonly elementRef: ElementRef<HTMLElement>,
    private readonly ngZone: NgZone,
  ) {
    effect(() => {
      const itemCount = this.itemCount();
      const heightPredictor = this.heightPredictor();
      if (itemCount !== this.previousItemCount) {
        this.heightsDirty = true;
        this.previousItemCount = itemCount;
        this.measuredHeights.clear();
      }
      if (this.heights.length > itemCount) {
        this.heights.splice(itemCount);
      } else if (this.heights.length < itemCount) {
        const startLength = this.heights.length;
        this.heights.length = itemCount;
        for (let i = startLength; i < itemCount; i++) {
          this.heights[i] = heightPredictor.predict(i);
        }
        this.updateSpacer();
      }
      this.handleChanges();
    });

    const resized = new Subject<void>();
    this.resizeObserver = new ResizeObserver(() => resized.next());
    resized.pipe(takeUntil(this.destroyed), debounceTime(1)).subscribe(() => {
      this.ngZone.run(() => {
        this.onResize();
      });
    });
    this.scrolled = this.ngZone.runOutsideAngular(() =>
      fromEvent(this.elementRef.nativeElement, 'scroll').pipe(
        map(() => this.elementRef.nativeElement.scrollTop),
      ),
    );
  }

  ngOnDestroy() {
    this.destroyed.next();
    this.destroyed.complete();
    this.resizeObserver.disconnect();
  }

  ngAfterViewInit() {
    this.resizeObserver.observe(this.elementRef.nativeElement);
    this.scrolled.pipe(takeUntil(this.destroyed)).subscribe(() => {
      this.handleChanges();
    });
    this.handleChanges();
  }

  ngAfterViewChecked() {
    this.updateSpacer();
  }

  isIndexVisible(index: number) {
    const range = this.visibleRange();
    return range.start <= index && index < range.end;
  }

  async scrollToIndex(index: number) {
    if (this.elementRef.nativeElement.clientHeight === 0 || this.heightsDirty) {
      await nextAnimationFrame();
      this.heightsDirty = false;
    }
    this.anchorIndex = index;
    const viewportHeight = this.elementRef.nativeElement.clientHeight;
    const targetItemHeight = this.heights[index];
    const centeringOffset = Math.floor((targetItemHeight - viewportHeight) / 2);

    const targetLogicalTop = this.getLogicalTop(index) + centeringOffset;
    this.scrollTo(this.toPhysicalScrollTop(targetLogicalTop));
  }

  updateHeight(index: number, elementRef: ElementRef<HTMLElement>) {
    const height = elementRef.nativeElement.offsetHeight;
    const offset = height - this.heights[index];
    const heightChanged = Math.abs(this.heights[index] - height) > 5;
    this.heights[index] = height;
    this.measuredHeights.add(index);

    if (offset !== 0) {
      const beforeVisibleAnchor =
        this.anchorIndex &&
        this.isIndexVisible(this.anchorIndex) &&
        index < this.anchorIndex;
      const notInRange = index > 0 && index <= this.visibleRange().start;
      if (beforeVisibleAnchor || notInRange) {
        const scale = this.getScrollScale();
        this.scrollTo(this.targetScrollTop + offset / scale);
        return;
      }
    }

    if (heightChanged) {
      this.checkViewportSize();
    }
  }

  checkViewportSize() {
    this.handleChanges();
    this.updateSpacer();
  }

  onWindowResize() {
    this.onResize();
  }

  private getLogicalTop(limit: number = this.itemCount()): number {
    let sum = 0;
    const maxI = Math.min(limit, this.itemCount(), this.heights.length);
    for (let i = 0; i < maxI; i++) {
      sum += this.heights[i];
    }
    return sum;
  }

  private toPhysicalScrollTop(logicalTop: number, useCeil = false): number {
    const scale = this.getScrollScale();
    const viewportHeight = this.elementRef.nativeElement.clientHeight;
    const scrollHeight = this.elementRef.nativeElement.scrollHeight;
    const physicalTop = useCeil
      ? Math.ceil(logicalTop / scale)
      : logicalTop / scale;
    return Math.max(0, Math.min(scrollHeight - viewportHeight, physicalTop));
  }

  private getScrollScale(): number {
    const logical = this.getLogicalTop();
    return logical > MAX_PHYSICAL_SCROLL_HEIGHT
      ? logical / MAX_PHYSICAL_SCROLL_HEIGHT
      : 1.0;
  }

  private handleChanges() {
    if (this.isScrolling) {
      return;
    }
    const itemCount = this.itemCount();
    if (itemCount === 0) {
      this.resetEmptyViewport();
      return;
    }

    const physicalTop = this.elementRef.nativeElement.scrollTop;
    this.targetScrollTop = physicalTop;

    if (this.isAtBottom(physicalTop)) {
      this.handleBottomDockedRange(itemCount);
      return;
    }

    this.updateViewportRangeFromScroll(itemCount, physicalTop);
  }

  private resetEmptyViewport() {
    this.scrollTo(0);
    this.contentWrapper().nativeElement.style.top = '0px';
    this.updateVisibleRange({start: 0, end: 0});
  }

  private isAtBottom(physicalTop: number): boolean {
    const scrollH = this.elementRef.nativeElement.scrollHeight;
    const maxPhysicalTop = scrollH - this.elementRef.nativeElement.clientHeight;
    return maxPhysicalTop > 0 && physicalTop >= maxPhysicalTop - 5;
  }

  private handleBottomDockedRange(itemCount: number) {
    const availableHeight = this.elementRef.nativeElement.clientHeight;
    let end = itemCount;
    let sumFromBottom = 0;
    while (end > 0 && sumFromBottom < availableHeight) {
      sumFromBottom += this.heights[--end];
    }
    const start = end;
    const physicalSpacerHeight = this.getPhysicalSpacerHeight();
    const top = Math.max(0, physicalSpacerHeight - sumFromBottom);
    this.contentWrapper().nativeElement.style.top = `${top}px`;
    this.updateVisibleRange({start, end: itemCount});
  }

  private getPhysicalSpacerHeight(): number {
    return Math.min(this.getLogicalTop(), MAX_PHYSICAL_SCROLL_HEIGHT);
  }

  private updateViewportRangeFromScroll(
    itemCount: number,
    physicalTop: number,
  ) {
    const scale = this.getScrollScale();
    const logicalTop = physicalTop * scale;

    let start = 0;
    let accumulatedLogicalHeight = 0;
    while (
      start < itemCount &&
      logicalTop > accumulatedLogicalHeight + this.heights[start]
    ) {
      accumulatedLogicalHeight += this.heights[start++];
    }

    const top = accumulatedLogicalHeight / scale;
    this.contentWrapper().nativeElement.style.top = `${top}px`;

    let end = start;
    accumulatedLogicalHeight += this.heights[end++];
    const availableHeight = this.elementRef.nativeElement.clientHeight;
    const targetLogicalTotalHeight = logicalTop + availableHeight * scale;
    while (
      end < itemCount &&
      accumulatedLogicalHeight < targetLogicalTotalHeight
    ) {
      accumulatedLogicalHeight += this.heights[end++];
    }

    this.updateVisibleRange({start, end});
  }

  private scrollTo(top: number) {
    if (
      this.targetScrollTop === top &&
      this.elementRef.nativeElement.scrollTop === top
    ) {
      return;
    }
    this.targetScrollTop = top;
    this.isScrolling = true;
    this.elementRef.nativeElement.scrollTo({
      behavior: 'instant',
      top: this.targetScrollTop,
    });
    this.isScrolling = false;
    this.handleChanges();
  }

  private updateSpacer() {
    const physicalHeight = this.getPhysicalSpacerHeight();
    this.spacer().nativeElement.style.flexBasis = `${physicalHeight}px`;
  }

  private updateVisibleRange(newValue: RenderedRange) {
    const current = this.visibleRange();
    if (newValue.start !== current.start || newValue.end !== current.end) {
      this.visibleRange.set(newValue);
      this.visibleRangeChanged.emit(newValue);
    }
  }

  private onResize() {
    const currentWidth = this.elementRef.nativeElement.clientWidth;
    const widthChanged =
      this.lastViewportWidth !== undefined &&
      Math.abs(this.lastViewportWidth - currentWidth) > 20;

    const currentRange = this.visibleRange();
    const anchorIndex = currentRange.start;
    this.lastViewportWidth = currentWidth;

    const heightPredictor = this.heightPredictor();
    if (widthChanged) {
      this.measuredHeights.clear();
      for (let i = 0; i < this.itemCount(); i++) {
        this.heights[i] = heightPredictor.predict(i);
      }
    } else {
      for (let i = 0; i < this.itemCount(); i++) {
        if (!this.isIndexVisible(i) && !this.measuredHeights.has(i)) {
          this.heights[i] = heightPredictor.predict(i);
        }
      }
    }
    this.updateSpacer();

    if (this.itemCount() > 0 && anchorIndex >= 0) {
      const logicalTop = this.getLogicalTop(anchorIndex);
      const physicalTop = this.toPhysicalScrollTop(logicalTop, true);
      this.elementRef.nativeElement.scrollTop = physicalTop;
      this.targetScrollTop = physicalTop;
    }

    this.handleChanges();
  }
}

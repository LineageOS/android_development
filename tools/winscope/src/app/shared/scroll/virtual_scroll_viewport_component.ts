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
        this.heights.push(
          ...Array.from({length: itemCount - this.heights.length}, (_, i) => {
            return heightPredictor.predict(i + this.heights.length - 1);
          }),
        );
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
    const scrollHeight = this.elementRef.nativeElement.scrollHeight;
    const targetItemHeight = this.heights[index];

    let targetTop = Math.floor((targetItemHeight - viewportHeight) / 2);
    for (let i = 0; i < index; i++) {
      targetTop += this.heights[i];
    }
    await this.scrollTo(
      Math.max(0, Math.min(scrollHeight - viewportHeight, targetTop)),
    );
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
        this.scrollTo(this.targetScrollTop + offset);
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

  private handleChanges() {
    if (this.isScrolling) {
      return;
    }
    const contentWrapper = this.contentWrapper();
    const itemCount = this.itemCount();
    if (itemCount === 0) {
      this.scrollTo(0);
      contentWrapper.nativeElement.style.top = '0px';
      this.updateVisibleRange({start: 0, end: 0});
      return;
    }

    const top = this.elementRef.nativeElement.scrollTop;
    this.targetScrollTop = top;

    let start = 0;
    let totalHeight = 0;
    while (start < itemCount && top > totalHeight + this.heights[start]) {
      totalHeight += this.heights[start++];
    }

    contentWrapper.nativeElement.style.top = `${totalHeight}px`;
    let end = start;
    totalHeight += this.heights[end++];
    const availableHeight = this.elementRef.nativeElement.clientHeight;
    const targetTotalHeight = top + availableHeight;
    while (end < itemCount && totalHeight < targetTotalHeight) {
      totalHeight += this.heights[end++];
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
    let sum = 0;
    const maxI = Math.min(this.itemCount(), this.heights.length);
    for (let i = 0; i < maxI; i++) {
      sum += this.heights[i];
    }
    this.spacer().nativeElement.style.flexBasis = `${sum}px`;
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

    if (widthChanged) {
      this.measuredHeights.clear();
    }
    this.lastViewportWidth = currentWidth;

    const heightPredictor = this.heightPredictor();
    for (let i = 0; i < this.itemCount(); i++) {
      if (!this.isIndexVisible(i) && !this.measuredHeights.has(i)) {
        this.heights[i] = heightPredictor.predict(i);
      }
    }
    this.updateSpacer();
    this.handleChanges();
  }
}

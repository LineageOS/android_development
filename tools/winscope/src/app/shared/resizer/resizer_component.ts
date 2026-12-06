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

import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnDestroy,
  OnInit,
  Signal,
} from '@angular/core';
import {MatIconModule} from '@angular/material/icon';
import {MouseEventButton} from '@common/mouse_event_button';

@Component({
  selector: 'resizer',
  standalone: true,
  imports: [MatIconModule],
  templateUrl: './resizer_component.ng.html',
  styleUrls: ['./resizer_component.scss'],
  host: {
    '(mousedown)': 'onMouseDown($event)',
    '(window:resize)': 'onWindowResize()',
    '[class.drag-vertical]': 'isDraggingVertical()',
    '[class.drag-horizontal]': '!isDraggingVertical()',
  },
})
export class ResizerComponent {
  private draggingReverse = false;
  private initialSize = 0;
  private initialOppositeSize = 0;
  private initialOffset = 0;
  private maxAllowedSize = Infinity;
  private minAllowedSize = 0;
  private oppositeSibling?: HTMLElement;
  private unsubscribeMouseMove?: () => void;
  private unsubscribeMouseUp?: () => void;

  readonly dragAxis = input.required<'horizontal' | 'vertical'>();
  readonly dependentView = input.required<HTMLElement>();
  readonly minSize = input<number>();

  readonly isDraggingVertical = computed(() => {
    return this.dragAxis() === 'vertical';
  });

  private readonly effectiveMinSize: Signal<number> = computed<number>(() => {
    const minSize = this.minSize();
    if (minSize !== undefined) {
      return minSize;
    }
    return this.isDraggingVertical() ? 36 : 200;
  });

  private readonly elementRef: ElementRef<HTMLElement> =
    inject<ElementRef<HTMLElement>>(ElementRef);

  ngOnInit() {
    this.resetAdjacentPanels();
  }

  ngOnDestroy() {
    this.unsubscribeFromMouseListeners();
    this.resetAdjacentPanels();
  }

  onMouseDown(event: MouseEvent) {
    if (event.button !== MouseEventButton.MAIN) {
      return;
    }
    const dependentView = this.dependentView();
    const resizerBeforeDependentView = !this.isResizerAfterDependentView();

    if (this.isDraggingVertical()) {
      this.draggingReverse = this.isDraggingReverse(
        this.elementRef.nativeElement.offsetTop,
        dependentView.offsetTop,
        resizerBeforeDependentView,
      );
    } else {
      this.draggingReverse = this.isDraggingReverse(
        this.elementRef.nativeElement.offsetLeft,
        dependentView.offsetLeft,
        resizerBeforeDependentView,
      );
    }

    this.initialSize = this.getDependentViewSize();
    this.initialOffset = this.getOffset(event);
    this.minAllowedSize = this.effectiveMinSize();

    this.oppositeSibling = this.getOppositeSibling(dependentView);
    if (this.oppositeSibling) {
      const isVertical = this.isDraggingVertical();
      this.initialOppositeSize = isVertical
        ? this.oppositeSibling.offsetHeight
        : this.oppositeSibling.offsetWidth;
      const siblingStyle = getComputedStyle(this.oppositeSibling);
      const oppositeMinSize = this.parsePx(
        isVertical ? siblingStyle.minHeight : siblingStyle.minWidth,
      );
      const siblingShrinkableSpace = Math.max(
        0,
        this.initialOppositeSize - oppositeMinSize,
      );
      this.maxAllowedSize = this.initialSize + siblingShrinkableSpace;
    } else {
      this.initialOppositeSize = 0;
      this.maxAllowedSize = Infinity;
    }

    this.unsubscribeFromMouseListeners();
    this.subscribeToMouseListeners();

    event.preventDefault();
  }

  onWindowResize() {
    this.resetParentPanels();
  }

  private isResizerAfterDependentView(): boolean {
    const dependentView = this.dependentView();
    const position =
      this.elementRef.nativeElement.compareDocumentPosition(dependentView);
    return !!(position & Node.DOCUMENT_POSITION_PRECEDING);
  }

  private getOppositeSibling(
    dependentView: HTMLElement,
  ): HTMLElement | undefined {
    const dependentPreceding = this.isResizerAfterDependentView();

    let sibling = dependentPreceding
      ? this.elementRef.nativeElement.nextElementSibling
      : this.elementRef.nativeElement.previousElementSibling;

    while (sibling) {
      if (
        sibling !== dependentView &&
        sibling.tagName.toLowerCase() !== 'resizer' &&
        sibling.tagName.toLowerCase() !== 'collapsed-sections'
      ) {
        const style = getComputedStyle(sibling);
        if (style.display !== 'none') {
          return sibling as HTMLElement;
        }
      }
      sibling = dependentPreceding
        ? sibling.nextElementSibling
        : sibling.previousElementSibling;
    }
    return undefined;
  }

  private isDraggingReverse(
    resizerPos: number,
    dependentPos: number,
    resizerBeforeDependentView: boolean,
  ): boolean {
    return resizerPos === dependentPos
      ? resizerBeforeDependentView
      : resizerPos < dependentPos;
  }

  private onMouseMove(event: MouseEvent) {
    let diff = this.getOffset(event) - this.initialOffset;
    if (this.draggingReverse) {
      diff *= -1;
    }
    this.setViewsSizes(diff);
    event.preventDefault();
  }

  private onMouseUp(event: MouseEvent) {
    if (event.button === MouseEventButton.MAIN) {
      this.unsubscribeFromMouseListeners();
    }
  }

  private getDependentViewSize(): number {
    const element = this.dependentView();
    return this.isDraggingVertical()
      ? element.offsetHeight
      : element.offsetWidth;
  }

  private setViewsSizes(diff: number) {
    const targetDependentSize = Math.min(
      Math.max(this.initialSize + diff, this.minAllowedSize),
      this.maxAllowedSize,
    );
    const appliedDiff = targetDependentSize - this.initialSize;

    const depStyle = this.dependentView().style;
    depStyle.flex = '0 1 auto';
    if (this.isDraggingVertical()) {
      depStyle.height = `${targetDependentSize}px`;
    } else {
      depStyle.width = `${targetDependentSize}px`;
    }

    if (this.oppositeSibling) {
      const targetOppositeSize = this.initialOppositeSize - appliedDiff;
      const oppStyle = this.oppositeSibling.style;
      oppStyle.flex = '0 1 auto';
      if (this.isDraggingVertical()) {
        oppStyle.height = `${targetOppositeSize}px`;
      } else {
        oppStyle.width = `${targetOppositeSize}px`;
      }
    }
  }

  private parsePx(val: string): number {
    const parsed = Number(val.replace('px', ''));
    return isNaN(parsed) ? 0 : parsed;
  }

  private getOffset(event: MouseEvent): number {
    return this.isDraggingVertical() ? event.clientY : event.clientX;
  }

  private unsubscribeFromMouseListeners() {
    this.unsubscribeMouseMove?.();
    this.unsubscribeMouseUp?.();
  }

  private subscribeToMouseListeners() {
    const mouseMoveListener = (event: MouseEvent) => {
      this.onMouseMove(event);
    };
    document.addEventListener('mousemove', mouseMoveListener);
    this.unsubscribeMouseMove = () => {
      document.removeEventListener('mousemove', mouseMoveListener);
    };
    const mouseUpListener = (event: MouseEvent) => {
      this.onMouseUp(event);
    };
    document.addEventListener('mouseup', mouseUpListener);
    this.unsubscribeMouseUp = () => {
      document.removeEventListener('mouseup', mouseUpListener);
    };
  }

  private resetAdjacentPanels() {
    const dependentView = this.dependentView();
    this.resetPanel(dependentView);
    const oppositeSibling =
      this.oppositeSibling ?? this.getOppositeSibling(dependentView);
    if (oppositeSibling) {
      this.resetPanel(oppositeSibling);
    }
  }

  private resetParentPanels() {
    const dependentView = this.dependentView();
    const parent = dependentView.parentElement;
    if (!parent) {
      this.resetAdjacentPanels();
      return;
    }
    for (const child of Array.from(parent.children) as HTMLElement[]) {
      if (child.tagName.toLowerCase() !== 'resizer') {
        this.resetPanel(child);
      }
    }
  }

  private resetPanel(panel: HTMLElement) {
    panel.style.width = '';
    panel.style.height = '';
    panel.style.flex = '';
  }
}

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

import {Component, effect, ElementRef, input, viewChild} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MatIconModule} from '@angular/material/icon';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {MouseEventButton} from '@common/mouse_event_button';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';

import {ResizerComponent} from './resizer_component';

describe('ResizerComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const horizontal = 'horizontal';
  const vertical = 'vertical';

  let component: TestHostComponent;
  let dom: DOMTestHelper<TestHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MatIconModule, ResizerComponent, TestHostComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(TestHostComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders drag icon for horizontal drag axis', async () => {
    dom.setComponentInput('dragAxis', horizontal);
    await dom.whenStable();
    expect(dom.find('.resizer:not(.drag-vertical)')).toBeDefined();
  });

  it('render rotated drag icon for vertical drag axis', async () => {
    dom.setComponentInput('dragAxis', vertical);
    await dom.whenStable();
    expect(dom.find('.resizer.drag-vertical')).toBeDefined();
  });

  it('changes width of before view when dragging along horizontal drag axis', async () => {
    await checkResizeFromDrag(horizontal, true);
  });

  it('changes height of before view when dragging along vertical drag axis', async () => {
    await checkResizeFromDrag(vertical, true);
  });

  it('changes width of after view when dragging along horizontal drag axis', async () => {
    await checkResizeFromDrag(horizontal, false);
  });

  it('changes height of after view when dragging along vertical drag axis', async () => {
    await checkResizeFromDrag(vertical, false);
  });

  it('check resize capped at minimum size', async () => {
    const view = component.getDependentView();
    const initialWidth = view.clientWidth;
    dom.setComponentInput('minSize', initialWidth - 5);
    await dom.whenStable();

    await dom.get('resizer').dragElement(-10, 0);
    checkDependentViewStyles(horizontal, initialWidth - 5);
  });

  it('does not resize if resizer is dragged with secondary mouse button', async () => {
    await dom.get('resizer').dragElement(10, 0, MouseEventButton.SECONDARY);
    checkNoStylesApplied();
  });

  it('does not resize if resizer is clicked', async () => {
    await dom.get('resizer').click();
    checkNoStylesApplied();
  });

  it('changes opposite sibling size inversely when dragging', async () => {
    const dependentView = component.getDependentView();
    const oppositeSibling = component.afterView().nativeElement;
    const initialOppositeWidth = oppositeSibling.clientWidth;
    await dom.get('resizer').dragElement(10, 0);
    expect(oppositeSibling.style.flex).toBe('0 1 auto');
    expect(oppositeSibling.style.width).toBe(`${initialOppositeWidth - 10}px`);
  });

  it('resets styles of dependent view and siblings on destroy', async () => {
    const dependentView = component.getDependentView();
    const oppositeSibling = component.afterView().nativeElement;
    await dom.get('resizer').dragElement(10, 0);
    expect(dependentView.style.flex).toBe('0 1 auto');
    expect(dependentView.style.width).not.toBe('');
    expect(oppositeSibling.style.flex).toBe('0 1 auto');
    expect(oppositeSibling.style.width).not.toBe('');
    dom.destroy();
    expect(dependentView.style.flex).toBe('');
    expect(dependentView.style.width).toBe('');
    expect(oppositeSibling.style.flex).toBe('');
    expect(oppositeSibling.style.width).toBe('');
  });

  it('resets styles on window resize', async () => {
    const dependentView = component.getDependentView();
    const oppositeSibling = component.afterView().nativeElement;
    await dom.get('resizer').dragElement(10, 0);
    expect(dependentView.style.width).not.toBe('');
    expect(oppositeSibling.style.width).not.toBe('');

    window.dispatchEvent(new Event('resize'));
    await dom.whenStable();

    expect(dependentView.style.flex).toBe('');
    expect(dependentView.style.width).toBe('');
    expect(oppositeSibling.style.flex).toBe('');
    expect(oppositeSibling.style.width).toBe('');
  });

  it('uses default min size if minSize input is undefined', async () => {
    component.beforeView().nativeElement.style.width = '300px';
    component.afterView().nativeElement.style.width = '500px';
    dom.setComponentInput('minSize', undefined);
    await dom.whenStable();
    await dom.get('resizer').dragElement(-500, 0);
    checkDependentViewStyles(horizontal, 200);

    dom.destroy();
    const fixture = TestBed.createComponent(TestHostComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    component.beforeView().nativeElement.style.height = '100px';
    component.afterView().nativeElement.style.height = '200px';
    await changeDragAxis(vertical);
    dom.setComponentInput('minSize', undefined);
    await dom.whenStable();
    await dom.get('resizer').dragElement(0, -500);
    checkDependentViewStyles(vertical, 36);
  });

  it('handles resizing when there is no opposite sibling', async () => {
    component.afterView().nativeElement.style.display = 'none';
    await dom.get('resizer').dragElement(10, 0);
    const dependentView = component.getDependentView();
    expect(dependentView.style.flex).toBe('0 1 auto');
    expect(dependentView.style.width).toBe('50px');
  });

  async function checkResizeFromDrag(
    dragAxis: 'horizontal' | 'vertical',
    dependentViewBefore: boolean,
  ) {
    if (!dependentViewBefore) {
      spyOn(component, 'getDependentView').and.returnValue(
        component.afterView().nativeElement,
      );
    }

    const isHoriz = dragAxis === horizontal;
    await changeDragAxis(dragAxis);

    const view = component.getDependentView();
    const initial = isHoriz ? view.clientWidth : view.clientHeight;
    const resizer = dom.get('resizer');

    const delta = 10;
    const sizeDiff = dependentViewBefore ? delta : -1 * delta;
    await resizer.dragElement(isHoriz ? delta : 0, isHoriz ? 0 : delta);
    checkDependentViewStyles(dragAxis, initial + sizeDiff);

    await resizer.dragElement(isHoriz ? -delta : 0, isHoriz ? 0 : -delta);
    checkDependentViewStyles(dragAxis, initial);
  }

  async function changeDragAxis(dragAxis: 'horizontal' | 'vertical') {
    dom.setComponentInput('dragAxis', dragAxis);
    await dom.whenStable();
  }

  function checkNoStylesApplied() {
    const dependentView = component.getDependentView();
    expect(dependentView.style.flex).toBe('');
    expect(dependentView.style.width).toBe('');
    expect(dependentView.style.height).toBe('');
  }

  function checkDependentViewStyles(
    dragAxis: 'horizontal' | 'vertical',
    size: number,
  ) {
    const dependentView = component.getDependentView();
    expect(dependentView.style.flex).toBe('0 1 auto');
    expect(dependentView.style.width).toBe(
      dragAxis === horizontal ? size + 'px' : '',
    );
    expect(dependentView.style.height).toBe(
      dragAxis === vertical ? size + 'px' : '',
    );
  }

  @Component({
    selector: 'host-component',
    standalone: true,
    template: `
      <div [style.display]="'flex'" #container>
        <div #before>before</div>
        <resizer
          [dragAxis]="dragAxis()"
          [dependentView]="getDependentView()"
          [minSize]="minSize()">
        </resizer>
        <div #after>after</div>
      </div>
    `,
    imports: [ResizerComponent],
  })
  class TestHostComponent {
    readonly dragAxis = input<'horizontal' | 'vertical'>(horizontal);

    container = viewChild.required<ElementRef<HTMLElement>>('container');
    beforeView = viewChild.required<ElementRef<HTMLElement>>('before');
    afterView = viewChild.required<ElementRef<HTMLElement>>('after');

    readonly minSize = input<number>(0);

    getDependentView(): HTMLElement {
      return this.beforeView().nativeElement;
    }

    constructor() {
      effect(() => {
        const dragAxis = this.dragAxis();
        const container = this.container().nativeElement;
        if (dragAxis === horizontal) {
          container.style.flexDirection = 'row';
        } else {
          container.style.flexDirection = 'column';
        }
      });
    }
  }
});

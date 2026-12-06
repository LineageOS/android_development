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
import {
  HeightPredictor,
  VirtualRow,
  VirtualScrollViewportComponent,
} from './virtual_scroll_viewport_component';

class FixedHeightPredictor implements HeightPredictor {
  constructor(private readonly rowHeight: number = 20) {}

  predict(_: number): number {
    return this.rowHeight;
  }
}

describe('VirtualScrollViewportComponent', () => {
  let dom: DOMTestHelper<VirtualScrollViewportComponent>;
  let component: VirtualScrollViewportComponent;

  beforeAll(() => {
    setupTestEnvironment();
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [VirtualScrollViewportComponent, VirtualRow],
    }).compileComponents();

    const fixture = TestBed.createComponent(VirtualScrollViewportComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('heightPredictor', new FixedHeightPredictor(20));
    dom.setComponentInput('itemCount', 0);

    mockScrollElement(200, 2000);
    await dom.whenStable();
  });

  it('can be created and initializes with empty range for 0 items', () => {
    expect(component).toBeTruthy();
    expect(component.visibleRange()).toEqual({start: 0, end: 0});
  });

  it('calculates initial visible range and spacer height for non-zero items', async () => {
    await setItems(100);
    expect(component.visibleRange()).toEqual({start: 0, end: 10});

    // Logical height = 100 items * 20px = 2000px
    const spacerEl = component.spacer().nativeElement;
    expect(spacerEl.style.flexBasis).toBe('2000px');
  });

  it('updates visible range when scrolled down', async () => {
    await setItems(100);
    dom.getHTMLElement().scrollTop = 400; // Scroll down 20 rows (400 / 20)
    component.checkViewportSize();
    expect(component.visibleRange()).toEqual({start: 19, end: 30});
  });

  it('implements virtual scroll coordinate scaling for large datasets (>1M items)', async () => {
    // 1000000 items at 20px each = 20000000px total logical height
    await setItems(1_000_000);

    // Physical spacer height must be capped at MAX_PHYSICAL_SCROLL_HEIGHT (10000000px)
    const spacerEl = component.spacer().nativeElement;
    expect(['10000000px', '1e+07px']).toContain(spacerEl.style.flexBasis);
    expect(component.visibleRange()).toEqual({start: 0, end: 20});
  });

  it('stabilizes bottom docking when scrolling to the extreme bottom of container', async () => {
    await setItems(100);
    const element = component.elementRef.nativeElement;
    element.scrollTop = element.scrollHeight - element.clientHeight;
    component.checkViewportSize();
    expect(component.visibleRange()).toEqual({start: 90, end: 100});
  });

  it('scrolls to index and updates visible range', async () => {
    await setItems(200);
    await component.scrollToIndex(50);
    await dom.whenStable();
    expect(component.visibleRange()).toEqual({start: 45, end: 56});
  });

  it('preserves top visible anchor index during resize/zoom operations', async () => {
    await setItems(100);
    const element = dom.getHTMLElement();
    element.scrollTop = 200; // Scroll to item 10
    component.checkViewportSize();
    expect(component.visibleRange()).toEqual({start: 9, end: 20});

    // Simulate window resize/zoom changing component height
    spyOnProperty(element, 'clientHeight', 'get').and.returnValue(300);
    component.onWindowResize();
    await dom.whenStable();
    expect(component.visibleRange()).toEqual({start: 8, end: 24});
  });

  function mockScrollElement(
    initialClientHeight = 200,
    initialScrollHeight = 2000,
  ) {
    const el = dom.getHTMLElement();
    el.style.height = '200px';
    el.style.display = 'block';
    el.style.overflowY = 'auto';

    let internalScrollTop = 0;
    Object.defineProperty(el, 'scrollTop', {
      get: () => internalScrollTop,
      set: (val: number) => {
        internalScrollTop = val;
      },
      configurable: true,
    });
    el.scrollTo = (options?: ScrollToOptions | number) => {
      if (typeof options === 'number') {
        internalScrollTop = options;
      } else if (options?.top) {
        internalScrollTop = options.top;
      }
    };

    let internalClientHeight = initialClientHeight;
    Object.defineProperty(el, 'clientHeight', {
      get: () => internalClientHeight,
      set: (val: number) => {
        internalClientHeight = val;
      },
      configurable: true,
    });

    let internalScrollHeight = initialScrollHeight;
    Object.defineProperty(el, 'scrollHeight', {
      get: () => internalScrollHeight,
      set: (val: number) => {
        internalScrollHeight = val;
      },
      configurable: true,
    });
  }

  async function setItems(count: number, itemHeight = 20) {
    const totalLogicalHeight = count * itemHeight;
    const element = dom.getHTMLElement();
    spyOnProperty(element, 'scrollHeight', 'get').and.returnValue(
      totalLogicalHeight,
    );
    dom.setComponentInput('itemCount', count);
    await dom.whenStable();
    component.checkViewportSize();
  }
});

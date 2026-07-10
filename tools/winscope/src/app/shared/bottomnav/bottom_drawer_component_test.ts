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
import {ElementRef, signal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';

import {MatDrawer, MatDrawerContainer, MatDrawerContent} from './bottom_drawer_component';

describe('BottomDrawerComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  describe('MatDrawer', () => {
    let component: MatDrawer;
    let dom: DOMTestHelper<MatDrawer>;

    beforeEach(async () => {
      await TestBed
          .configureTestingModule({
            imports: [MatDrawer],
          })
          .compileComponents();
      const fixture = TestBed.createComponent(MatDrawer);
      component = fixture.componentInstance;
      dom = new DOMTestHelper(fixture, fixture.nativeElement);
      await dom.whenRenderingDone();
      await dom.whenStable();
    });

    it('can be created', () => {
      expect(component).toBeTruthy();
    });

    it('drawer opens on ViewInit', (done) => {
      requestAnimationFrame(async () => {
        await dom.whenStable();
        const drawer = dom.getHTMLElement();
        expect(drawer.style.transform).toBe('none');
        expect(drawer.style.visibility).toBe('visible');
        done();
      });
    });

    it('drawer closes when isOpen is set to false', async () => {
      component.isOpen.set(false);
      await dom.whenRenderingDone();
      await dom.whenStable();

      const drawerElement = dom.getHTMLElement();
      expect(drawerElement.style.transform).toBe('translate3d(0px, 100%, 0px)');
      expect(drawerElement.style.visibility).toBe('hidden');
    });
  });

  describe('MatDrawerContent', () => {
    let component: MatDrawerContent;
    let dom: DOMTestHelper<MatDrawerContent>;
    let mockContainer: MatDrawerContainer;

    beforeEach(async () => {
      mockContainer = {
        contentMargins:
            signal<{top?: number; bottom?: number}>({top: -10, bottom: 20}),
      } as unknown as MatDrawerContainer;
      await TestBed
          .configureTestingModule({
            imports: [MatDrawerContent],
            providers: [
              {provide: MatDrawerContainer, useValue: mockContainer},
            ],
          })
          .compileComponents();
      const fixture = TestBed.createComponent(MatDrawerContent);
      component = fixture.componentInstance;
      dom = new DOMTestHelper(fixture, fixture.nativeElement);
      await dom.whenStable();
    });

    it('can be created', () => {
      expect(component).toBeTruthy();
    });

    it('applies top and bottom margin according to container contentMargins',
       () => {
         const el = dom.getHTMLElement();
         expect(el.style.marginTop).toBe('-10px');
         expect(el.style.marginBottom).toBe('20px');
       });
  });

  describe('MatDrawerContainer', () => {
    let originalResizeObserver: typeof ResizeObserver;
    let resizeCallback: ResizeObserverCallback|undefined;

    let dom: DOMTestHelper<MatDrawerContainer>;
    let component: MatDrawerContainer;

    beforeAll(() => {
      originalResizeObserver = window.ResizeObserver;
      window.ResizeObserver =
          MockResizeObserver as unknown as typeof ResizeObserver;
    });

    afterAll(() => {
      window.ResizeObserver = originalResizeObserver;
    });

    beforeEach(async () => {
      resizeCallback = undefined;
      await TestBed
          .configureTestingModule({
            imports: [MatDrawerContainer],
          })
          .compileComponents();
      const fixture = TestBed.createComponent(MatDrawerContainer);
      component = fixture.componentInstance;
      dom = new DOMTestHelper(fixture, fixture.nativeElement);
      await dom.whenStable();
    });

    it('can be created', () => {
      expect(component).toBeTruthy();
    });

    it('computes content margins based on drawer height and mode', () => {
      setUpTest(10);
      spyOn(component, 'drawerView').and.returnValue(createMockElementRef(50));
      expect(resizeCallback).toBeDefined();
      resizeCallback?.([], {} as unknown as ResizeObserver);
      expect(component.contentMargins()).toEqual({top: -40, bottom: 50});
    });

    it('updates content margins on window resize', () => {
      setUpTest(0);
      const spy = spyOn(component, 'drawerView')
                      .and.returnValue(createMockElementRef(50));
      expect(resizeCallback).toBeDefined();
      resizeCallback?.([], {} as unknown as ResizeObserver);
      expect(component.contentMargins()).toEqual({top: -50, bottom: 50});

      spy.and.returnValue(createMockElementRef(100));
      resizeCallback?.([], {} as unknown as ResizeObserver);
      expect(component.contentMargins()).toEqual({top: -100, bottom: 100});
    });

    function setUpTest(height: number) {
      const drawerMode = signal<'push'|'overlay'>('push');
      const baseHeight = signal(height);
      spyOn(component, 'drawer').and.returnValue({
        mode: drawerMode,
        baseHeight
      } as unknown as MatDrawer);
    }

    function createMockElementRef(height: number): jasmine.SpyObj<ElementRef> {
      const mockNativeElement = jasmine.createSpyObj<HTMLElement>(
          'nativeElement', [], {offsetHeight: height});
      return jasmine.createSpyObj<ElementRef>(
          'ElementRef', [], {nativeElement: mockNativeElement});
    }

    class MockResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallback = callback;
      }
      observe(target: Element, options?: ResizeObserverOptions) {}
      unobserve(target: Element) {}
      disconnect() {}
    }
  });
});

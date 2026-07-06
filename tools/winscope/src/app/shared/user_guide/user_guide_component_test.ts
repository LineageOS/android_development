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
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {AngularViewer} from '@app/shared/angular_viewer';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {Timer} from '@common/time/timer';
import {makeEmptyTrace} from '@trace_api/testing/trace_test_helpers';
import {TraceType} from '@trace_api/trace_type';

import {UserGuideComponent} from './user_guide_component';

describe('UserGuideComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: UserGuideComponent;
  let dom: DOMTestHelper<UserGuideComponent>;
  let store: InMemoryStorage;

  beforeEach(async () => {
    store = new InMemoryStorage();
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,
            MatIconModule,
            MatButtonModule,
            MatTooltipModule,
            UserGuideComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(UserGuideComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('store', store);
    await dom.whenStable();
  });

  afterEach(() => {
    dom?.destroy();
  });


  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders first step', () => {
    dom.checkText('Welcome to Winscope!');
    dom.get('.btn-back').checkDisabled(true);
    dom.get('.btn-skip').checkDisabled(true);
  });

  it('navigates to next step and previous step', async () => {
    const nextButton = dom.get('.btn-next');
    nextButton.checkTextExact('Next');
    await nextButton.click();
    dom.checkText('Timeline Navigation');

    await dom.findAndClick('.btn-back');
    dom.checkText('Welcome to Winscope');
  });

  it('updates highlight style when targeting element', async () => {
    const mockElement = document.createElement('div');
    spyOn(mockElement, 'getBoundingClientRect').and.returnValue({
      top: 10,
      left: 20,
      width: 100,
      height: 50,
    } as DOMRect);
    spyOn(document, 'querySelector').and.returnValue(mockElement);

    component.currentStepIndex.set(1);  // Step with targetSelector
    await dom.whenStable();
    await dom.whenRenderingDone();
    await new Timer(50, 50).sleepMs();  // Allow UI render to complete.

    const style = component.highlightStyle();
    expect(style.top).toEqual('10px');
    expect(style.left).toEqual('20px');
    expect(style.width).toEqual('100px');
    expect(style.height).toEqual('50px');
  });

  it('updates highlight style on window resize', async () => {
    const mockElement = document.createElement('div');
    const rectSpy =
        spyOn(mockElement, 'getBoundingClientRect').and.returnValue({
          top: 10,
          left: 20,
          width: 100,
          height: 50,
        } as DOMRect);
    spyOn(document, 'querySelector').and.returnValue(mockElement);

    component.currentStepIndex.set(1);  // Step with targetSelector
    await dom.whenStable();
    await dom.whenRenderingDone();
    await new Timer(50, 50).sleepMs();  // Allow UI render to complete.

    rectSpy.and.returnValue({
      top: 15,
      left: 25,
      width: 110,
      height: 55,
    } as DOMRect);

    window.dispatchEvent(new Event('resize'));
    await dom.whenStable();
    await dom.whenRenderingDone();

    const style = component.highlightStyle();
    expect(style.top).toEqual('15px');
    expect(style.left).toEqual('25px');
    expect(style.width).toEqual('110px');
    expect(style.height).toEqual('55px');
  });


  it('saves category state in real time when steps are viewed', async () => {
    await dom.whenStable();
    expect(store.get(UserGuideComponent.STORE_KEY_PREFIX + 'start'))
        .toEqual(
            'true',
        );
  });

  it('emits closed event on button or overlay click', async () => {
    let closed = false;
    component.closed.subscribe(() => {
      closed = true;
    });
    await dom.findAndClick('.btn-close');
    expect(closed).toBeTrue();

    closed = false;
    await dom.findAndClick('.guide-overlay');
    expect(closed).toBeTrue();
  });

  it('dynamically appends viewer steps based on loaded trace types',
     async () => {
       const initialStepsCount = component.steps().length;

       const traceSf = makeEmptyTrace(TraceType.SURFACE_FLINGER);
       const mockViewerSF = {
         getTraces: () => [traceSf],
       } as unknown as AngularViewer;
       dom.setComponentInput('viewers', [mockViewerSF]);
       await dom.whenStable();

       let updatedSteps = component.steps();
       expect(updatedSteps.length).toBeGreaterThan(initialStepsCount);
       expect(
           updatedSteps.some((s) => s.title === 'SurfaceFlinger View'),
           )
           .toBeTrue();

       const traceInput = makeEmptyTrace(TraceType.INPUT_EVENT_MERGED);
       const mockViewerInput = {
         getTraces: () => [traceInput],
       } as unknown as AngularViewer;
       dom.setComponentInput('viewers', [mockViewerSF, mockViewerInput]);
       await dom.whenStable();

       updatedSteps = component.steps();
       expect(updatedSteps.some((s) => s.title === 'Input View')).toBeTrue();

       const traceProtolog = makeEmptyTrace(TraceType.PROTO_LOG);
       const mockViewerProtoLog = {
         getTraces: () => [traceProtolog],
       } as unknown as AngularViewer;
       dom.setComponentInput('viewers', [
         mockViewerSF,
         mockViewerInput,
         mockViewerProtoLog,
       ]);
       await dom.whenStable();

       updatedSteps = component.steps();
       expect(updatedSteps.some((s) => s.title === 'ProtoLog View')).toBeTrue();
       expect(
           updatedSteps.some((s) => s.title === 'ProtoLog Keyboard Navigation'),
           )
           .toBeTrue();

       const traceVc = makeEmptyTrace(TraceType.VIEW_CAPTURE);
       const mockViewerViewCapture = {
         getTraces: () => [traceVc],
       } as unknown as AngularViewer;
       dom.setComponentInput('viewers', [
         mockViewerSF,
         mockViewerInput,
         mockViewerProtoLog,
         mockViewerViewCapture,
       ]);
       await dom.whenStable();

       updatedSteps = component.steps();
       expect(
           updatedSteps.some((s) => s.title === 'View Capture View'),
           )
           .toBeTrue();
     });

  it('emits stepChanged event when current step has a traceType', async () => {
    const traceSf = makeEmptyTrace(TraceType.SURFACE_FLINGER);
    const mockViewerSF = {
      getTraces: () => [traceSf],
    } as unknown as AngularViewer;
    dom.setComponentInput('viewers', [mockViewerSF]);
    await dom.whenStable();

    let emittedTraceType: TraceType|undefined;
    component.stepChanged.subscribe((traceType) => {
      emittedTraceType = traceType;
    });

    const sfStepIndex = component.steps().findIndex(
        (s) => s.traceType === TraceType.SURFACE_FLINGER);
    expect(sfStepIndex).toBeGreaterThanOrEqual(0);

    component.currentStepIndex.set(sfStepIndex);
    await dom.whenStable();

    expect(emittedTraceType).toEqual(TraceType.SURFACE_FLINGER);

    const searchStepIndex =
        component.steps().findIndex((s) => s.traceType === TraceType.SEARCH);
    expect(searchStepIndex).toBeGreaterThanOrEqual(sfStepIndex);

    component.currentStepIndex.set(searchStepIndex);
    await dom.whenStable();

    expect(emittedTraceType).toEqual(TraceType.SEARCH);
  });

  it('restores last step index on init and persists step changes', async () => {
    store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '2');
    const fixture = TestBed.createComponent(UserGuideComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('store', store);
    await dom.whenStable();
    expect(component.currentStepIndex()).toEqual(2);

    await dom.findAndClick('.btn-next');
    expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toEqual('3');
  });

  it('restart button resets step index and removes persisted state',
     async () => {
       component.currentStepIndex.set(5);
       store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '5');
       const restartButton = dom.get('.btn-restart');
       await restartButton.checkTooltip('Restart guide');
       await restartButton.click();
       expect(component.currentStepIndex()).toEqual(0);
       expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toEqual('0');
     });

  it('skip button skips steps of current category', async () => {
    component.currentStepIndex.set(1);
    await dom.whenStable();

    const initialCategory = component.currentStep().category;
    const remainingSteps = component.steps().slice(2);
    const targetIndex =
        remainingSteps.findIndex((s) => s.category !== initialCategory) + 2;
    expect(targetIndex).not.toBe(1);

    await dom.findAndClick('.btn-skip');
    expect(component.currentStepIndex()).toEqual(targetIndex);
  });

  it('completes guide, removes persisted state and closes guide', async () => {
    component.currentStepIndex.set(component.steps().length - 1);
    await dom.whenStable();
    let closed = false;
    component.closed.subscribe(() => {
      closed = true;
    });
    store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '2');

    const nextButton = dom.get('.btn-next');
    nextButton.checkTextExact('Finish');
    await nextButton.click();
    expect(closed).toBeTrue();
    expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toBeUndefined();
  });
});

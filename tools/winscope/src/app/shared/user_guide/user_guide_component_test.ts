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

import {ComponentFixture, TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {By} from '@angular/platform-browser';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {AngularViewer} from '@app/shared/angular_viewer';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {TraceType} from '@trace_api/trace_type';

import {UserGuideComponent} from './user_guide_component';

describe('UserGuideComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: UserGuideComponent;
  let fixture: ComponentFixture<UserGuideComponent>;
  let dom: DOMTestHelper<UserGuideComponent>;
  let store: InMemoryStorage;

  beforeEach(async () => {
    store = new InMemoryStorage();
    await TestBed.configureTestingModule({
      imports: [
        NoopAnimationsModule,
        MatIconModule,
        MatButtonModule,
        UserGuideComponent,
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(UserGuideComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('store', store);
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders first step', () => {
    dom.checkText('Welcome to Winscope!');
  });

  it('navigates to next step', async () => {
    const nextButton = fixture.debugElement.query(
      By.css('.btn-next'),
    ).nativeElement;
    nextButton.click();
    fixture.detectChanges();
    await dom.whenStable();
    dom.checkText('Timeline Navigation');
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

    component.currentStepIndex.set(1); // Step with targetSelector
    fixture.detectChanges();
    await dom.whenStable();

    // Wait for the setTimeout in the effect
    await new Promise((resolve) => setTimeout(resolve, 0));

    const style = component.highlightStyle();
    expect(style.top).toEqual('10px');
    expect(style.left).toEqual('20px');
    expect(style.width).toEqual('100px');
    expect(style.height).toEqual('50px');
  });

  it('saves category state in real time when steps are viewed', async () => {
    fixture.detectChanges();
    await dom.whenStable();
    expect(store.get(UserGuideComponent.STORE_KEY_PREFIX + 'timeline')).toEqual(
      'true',
    );
  });

  it('emits closed event', async () => {
    let closed = false;
    component.closed.subscribe(() => {
      closed = true;
    });
    component.close();
    expect(closed).toBeTrue();
  });

  it('dynamically appends viewer steps based on loaded trace types', () => {
    const initialStepsCount = component.steps().length;

    const mockViewerSF = {
      getTraces: () => [{type: TraceType.SURFACE_FLINGER}],
    } as unknown as AngularViewer;
    fixture.componentRef.setInput('viewers', [mockViewerSF]);
    fixture.detectChanges();

    let updatedSteps = component.steps();
    expect(updatedSteps.length).toBeGreaterThan(initialStepsCount);
    expect(
      updatedSteps.some((s) => s.title === 'SurfaceFlinger View'),
    ).toBeTrue();

    const mockViewerInput = {
      getTraces: () => [{type: TraceType.INPUT_EVENT_MERGED}],
    } as unknown as AngularViewer;
    fixture.componentRef.setInput('viewers', [mockViewerSF, mockViewerInput]);
    fixture.detectChanges();

    updatedSteps = component.steps();
    expect(updatedSteps.some((s) => s.title === 'Input View')).toBeTrue();

    const mockViewerProtoLog = {
      getTraces: () => [{type: TraceType.PROTO_LOG}],
    } as unknown as AngularViewer;
    fixture.componentRef.setInput('viewers', [
      mockViewerSF,
      mockViewerInput,
      mockViewerProtoLog,
    ]);
    fixture.detectChanges();

    updatedSteps = component.steps();
    expect(updatedSteps.some((s) => s.title === 'ProtoLog View')).toBeTrue();
    expect(
      updatedSteps.some((s) => s.title === 'ProtoLog Keyboard Navigation'),
    ).toBeTrue();

    const mockViewerViewCapture = {
      getTraces: () => [{type: TraceType.VIEW_CAPTURE}],
    } as unknown as AngularViewer;
    fixture.componentRef.setInput('viewers', [
      mockViewerSF,
      mockViewerInput,
      mockViewerProtoLog,
      mockViewerViewCapture,
    ]);
    fixture.detectChanges();

    updatedSteps = component.steps();
    expect(
      updatedSteps.some((s) => s.title === 'View Capture View'),
    ).toBeTrue();
  });

  it('emits stepChanged event when current step has a traceType', async () => {
    const mockViewerSF = {
      getTraces: () => [{type: TraceType.SURFACE_FLINGER}],
    } as unknown as AngularViewer;
    fixture.componentRef.setInput('viewers', [mockViewerSF]);
    fixture.detectChanges();

    let emittedTraceType: TraceType | undefined;
    component.stepChanged.subscribe((traceType) => {
      emittedTraceType = traceType;
    });

    const sfStepIndex = component
      .steps()
      .findIndex((s) => s.traceType === TraceType.SURFACE_FLINGER);
    expect(sfStepIndex).toBeGreaterThanOrEqual(0);

    component.currentStepIndex.set(sfStepIndex);
    fixture.detectChanges();
    await dom.whenStable();

    expect(emittedTraceType).toEqual(TraceType.SURFACE_FLINGER);
  });

  it('restores last step index on init and persists step changes', async () => {
    store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '2');
    fixture = TestBed.createComponent(UserGuideComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('store', store);
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    fixture.detectChanges();
    await dom.whenStable();

    expect(component.currentStepIndex()).toEqual(2);

    component.nextStep();
    fixture.detectChanges();
    await dom.whenStable();

    expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toEqual('3');
  });

  it('restartGuide resets step index and removes persisted state', async () => {
    component.currentStepIndex.set(5);
    store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '5');

    component.restartGuide();
    fixture.detectChanges();

    expect(component.currentStepIndex()).toEqual(0);
    expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toEqual('0');
  });

  it('skipCategory skips steps of current category', async () => {
    const initialCategory = component.currentStep().category;
    const steps = component.steps();
    const targetIndex = steps.findIndex((s) => s.category !== initialCategory);
    expect(targetIndex).toBeGreaterThan(0);

    component.skipCategory();
    fixture.detectChanges();

    expect(component.currentStepIndex()).toEqual(targetIndex);
  });

  it('completeGuide removes persisted state and closes guide', async () => {
    let closed = false;
    component.closed.subscribe(() => {
      closed = true;
    });
    store.add(UserGuideComponent.STORE_KEY_LAST_INDEX, '2');

    component.completeGuide();
    fixture.detectChanges();

    expect(closed).toBeTrue();
    expect(store.get(UserGuideComponent.STORE_KEY_LAST_INDEX)).toBeUndefined();
  });
});

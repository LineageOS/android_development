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
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatRippleModule} from '@angular/material/core';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {TraceSelectorComponent} from '@app/shared/timeline/trace_selector_component';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {Trace} from '@trace_api/trace';
import {TraceType} from '@trace_api/trace_type';
import {TimelineData} from '@ui/timeline/timeline_data';

describe('TraceSelectorComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: TraceSelectorComponent;
  let dom: DOMTestHelper<TraceSelectorComponent>;
  let timelineData: TimelineData;
  let sortedTraces: Array<Trace<unknown>>;
  let selectedTraces: Array<Trace<unknown>>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        FormsModule,
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatRippleModule,
        MatSelectModule,
        MatTooltipModule,
        NoopAnimationsModule,
        TraceSelectorComponent,
      ],
    }).compileComponents();

    const converter = makeConverterZeroRteOffsets();
    const time100 = converter.makeTimestampFromRealNs(BigInt(100));
    const time110 = converter.makeTimestampFromRealNs(BigInt(110));

    const traces = new TracesBuilder()
      .setTimestamps(TraceType.SURFACE_FLINGER, [time100, time110])
      .setTimestamps(TraceType.WINDOW_MANAGER, [time100, time110])
      .build();

    timelineData = new TimelineData();
    await timelineData.initialize(traces, undefined, converter);

    sortedTraces = [
      traces.getTrace(TraceType.SURFACE_FLINGER)!,
      traces.getTrace(TraceType.WINDOW_MANAGER)!,
    ];
    selectedTraces = [...sortedTraces];

    const fixture = TestBed.createComponent(TraceSelectorComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);

    dom.setComponentInput('timelineData', timelineData);
    dom.setComponentInput('sortedTraces', sortedTraces);
    dom.setComponentInput('selectedTraces', selectedTraces);
    await dom.whenStable();
  });

  afterEach(() => {
    dom.destroy();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders correctly', () => {
    expect(dom.get('.trace-selector')).toBeDefined();
    const traceIcons = dom.findAll('.trace-icon');
    expect(traceIcons.length).toBe(2);
  });

  it('updates selectedTraces when a trace is clicked', async () => {
    await dom.openMatSelect();
    const options = dom.getMatSelectPanel().findAll('mat-option');
    expect(options.length).toBe(2);

    await options[1].click();
    await dom.whenStable();
    expect(component.selectedTraces().length).toBe(1);
    expect(component.selectedTraces()[0].type).toBe(TraceType.SURFACE_FLINGER);
  });

  it('disables trace option when it is active or missing in timelineData', () => {
    const surfaceFlingerTrace = sortedTraces[0];
    const windowManagerTrace = sortedTraces[1];

    expect(component.isOptionDisabled(surfaceFlingerTrace)).toBeTrue();
    expect(component.isOptionDisabled(windowManagerTrace)).toBeFalse();

    timelineData.trySetActiveTrace(windowManagerTrace);

    expect(component.isOptionDisabled(surfaceFlingerTrace)).toBeFalse();
    expect(component.isOptionDisabled(windowManagerTrace)).toBeTrue();

    const converter = makeConverterZeroRteOffsets();
    const time100 = converter.makeTimestampFromRealNs(BigInt(100));
    const missingTrace = new TracesBuilder()
      .setTimestamps(TraceType.PROTO_LOG, [time100])
      .build()
      .getTrace(TraceType.PROTO_LOG)!;

    expect(component.isOptionDisabled(missingTrace)).toBeTrue();
  });

  it('renders more_horiz icon when over 8 traces are selected', async () => {
    const newSelectedTraces: Array<Trace<unknown>> = [];
    const types = [
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      TraceType.INPUT_METHOD_CLIENTS,
      TraceType.INPUT_METHOD_MANAGER_SERVICE,
      TraceType.INPUT_METHOD_SERVICE,
      TraceType.TRANSACTIONS,
      TraceType.WM_TRANSITION,
      TraceType.SHELL_TRANSITION,
    ];

    const converter = makeConverterZeroRteOffsets();
    const time100 = converter.makeTimestampFromRealNs(BigInt(100));

    for (const type of types) {
      const trace = new TracesBuilder()
        .setTimestamps(type, [time100])
        .build()
        .getTrace(type);
      if (trace !== undefined) {
        newSelectedTraces.push(trace);
      }
    }

    dom.setComponentInput('selectedTraces', newSelectedTraces);
    await dom.whenStable();

    const traceIcons = dom.findAll('.trace-icon');
    expect(traceIcons.length).toBe(8); // 7 traces + 1 more_horiz icon
    expect(traceIcons[7].getText()).toBe('more_horiz');
  });

  it('supports two-way binding of selectedTraces', async () => {
    let emittedTraces: Array<Trace<unknown>> | undefined;
    component.selectedTraces.subscribe((traces) => {
      emittedTraces = traces;
    });

    await dom.openMatSelect();
    const options = dom.getMatSelectPanel().findAll('mat-option');
    await options[1].click();
    await dom.whenStable();

    expect(component.selectedTraces().length).toBe(1);
    expect(emittedTraces).toBeDefined();
    expect(emittedTraces?.length).toBe(1);
    expect(emittedTraces![0].type).toBe(TraceType.SURFACE_FLINGER);

    dom.setComponentInput('selectedTraces', []);
    await dom.whenStable();

    const traceIcons = dom.findAll('.trace-icon');
    expect(traceIcons.length).toBe(0);
  });
});

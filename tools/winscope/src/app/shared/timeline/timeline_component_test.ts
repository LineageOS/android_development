/*
 * Copyright (C) 2022 The Android Open Source Project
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

import {ClipboardModule} from '@angular/cdk/clipboard';
import {DragDropModule} from '@angular/cdk/drag-drop';
import {CdkMenuModule} from '@angular/cdk/menu';
import {TestBed} from '@angular/core/testing';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';
import {MatSelect, MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {MatDrawer, MatDrawerContainer, MatDrawerContent,} from '@app/shared/bottomnav/bottom_drawer_component';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DefaultTimelineRowComponent} from '@app/shared/timeline/expanded_timeline/default_timeline_row_component';
import {ExpandedTimelineComponent} from '@app/shared/timeline/expanded_timeline/expanded_timeline_component';
import {TransitionTimelineComponent} from '@app/shared/timeline/expanded_timeline/transition_timeline_component';
import {MiniTimelineComponent} from '@app/shared/timeline/mini_timeline/mini_timeline_component';
import {SliderComponent} from '@app/shared/timeline/mini_timeline/slider_component';
import {assertDefined} from '@common/assert';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {Store} from '@common/store/store';
import {checkTooltips, DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeConverterZeroRteOffsets} from '@common/time/testing/test_helpers';
import {TimeRange} from '@common/time/time';
import {Timer} from '@common/time/timer';
import {WinscopeEvent} from '@messaging/winscope_event';
import {CanvasEntry, MediaBasedTraceEntry, VideoEntry,} from '@trace/media_based/media_based_trace_entry';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {Thumbnail} from '@trace/media_based/thumbnail';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {makeEmptyTrace} from '@trace_api/testing/trace_test_helpers';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {Trace, TraceEntry} from '@trace_api/trace';
import {ActiveTraceChanged, InitializeTraceSearchRequest, TraceAddRequest, TracePositionUpdate, TraceRemoveRequest, TraceSearchCompleted, TraceSearchInitialized, TraceSearchRequest,} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {QueryResult} from '@trace_processor/query_result';
import {makeSearchTraceSpies} from '@trace_processor/testing/test_utils';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {BookmarksChanged} from '@ui/shared/events/misc_events';
import {PlaybackSpeedChange, PlaybackStateChangeHandled, PlaybackStateChangeRequest,} from '@ui/shared/playback/events';
import {PlaybackState} from '@ui/shared/playback/playback_state';
import {TabbedViewSwitched} from '@ui/shared/viewers/tabbed_view_events';
import {Viewer, ViewType} from '@ui/shared/viewers/viewer';
import {TimelineData} from '@ui/timeline/timeline_data';
import {ExpandedTimelineToggled} from '@ui/timeline/timeline_events';

import {PlaybackControlsComponent} from './playback_component';
import {TimelineComponent} from './timeline_component';

describe('TimelineComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const converter = makeConverterZeroRteOffsets();

  const time90 = converter.makeTimestampFromRealNs(BigInt(90));
  const time100 = converter.makeTimestampFromRealNs(BigInt(100));
  const time101 = converter.makeTimestampFromRealNs(BigInt(101));
  const time105 = converter.makeTimestampFromRealNs(BigInt(105));
  const time110 = converter.makeTimestampFromRealNs(BigInt(110));
  const time112 = converter.makeTimestampFromRealNs(BigInt(112));

  const time2000 = converter.makeTimestampFromRealNs(BigInt(2000));
  const time3000 = converter.makeTimestampFromRealNs(BigInt(3000));
  const time4000 = converter.makeTimestampFromRealNs(BigInt(4000));
  const time6000 = converter.makeTimestampFromRealNs(BigInt(6000));
  const time8000 = converter.makeTimestampFromRealNs(BigInt(8000));

  const position90 = TracePosition.fromTimestamp(time90);
  const position100 = TracePosition.fromTimestamp(time100);
  const position105 = TracePosition.fromTimestamp(time105);
  const position110 = TracePosition.fromTimestamp(time110);
  const position112 = TracePosition.fromTimestamp(time112);

  const nextEntrySelector = '#next_entry_button';
  const prevEntrySelector = '#prev_entry_button';

  let component: TimelineComponent;
  let dom: DOMTestHelper<TimelineComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            FormsModule,
            MatButtonModule,
            MatFormFieldModule,
            MatInputModule,
            MatIconModule,
            MatSelectModule,
            MatTooltipModule,
            ReactiveFormsModule,
            NoopAnimationsModule,
            DragDropModule,
            ClipboardModule,
            CdkMenuModule,
            MatProgressSpinnerModule,
            ExpandedTimelineComponent,
            DefaultTimelineRowComponent,
            MatDrawer,
            MatDrawerContainer,
            MatDrawerContent,
            MiniTimelineComponent,
            TimelineComponent,
            SliderComponent,
            TimelineComponent,
            TransitionTimelineComponent,
            PlaybackControlsComponent,
          ],
        })
        .compileComponents();
    resetDom(new InMemoryStorage());
  });

  afterEach(() => {
    dom.destroy();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('can be expanded', async () => {
    const traces =
        new TracesBuilder()
            .setTimestamps(TraceType.SURFACE_FLINGER, [time100, time110])
            .build();
    await component.timelineData().initialize(traces, undefined, converter);
    await dom.whenStable();

    // initially not expanded
    let expandedTimelineElement = dom.findByDirective(
        ExpandedTimelineComponent,
    );
    expect(expandedTimelineElement).toBeUndefined();

    let isExpanded = false;
    component.setEmitEvent(async (event: WinscopeEvent) => {
      expect(event).toBeInstanceOf(ExpandedTimelineToggled);
      isExpanded = (event as ExpandedTimelineToggled).isTimelineExpanded;
    });

    const button = await dom.findAndClick(`.${component.TOGGLE_BUTTON_CLASS}`);
    expandedTimelineElement = dom.findByDirective(ExpandedTimelineComponent);
    expect(expandedTimelineElement).toBeDefined();
    expect(isExpanded).toBeTrue();

    await button.click();
    expandedTimelineElement = dom.findByDirective(ExpandedTimelineComponent);
    expect(expandedTimelineElement).toBeUndefined();
    expect(isExpanded).toBeFalse();
  });

  it('handles empty traces', async () => {
    const traces =
        new TracesBuilder().setEntries(TraceType.SURFACE_FLINGER, []).build();
    await component.timelineData().initialize(traces, undefined, converter);
    await dom.whenStable();

    expect(dom.find('.time-selector')).toBeUndefined();
    expect(dom.find('.trace-selector')).toBeUndefined();

    const errorMessageContainer = dom.get('.no-timeline-msg');
    errorMessageContainer.checkText('No timeline to show!');
    errorMessageContainer.checkText('All loaded traces contain no timestamps.');

    await checkNoTimelineNavigation();
  });

  it('handles some empty traces and some with one timestamp', async () => {
    await loadTracesWithOneTimestamp();

    expect(dom.find('#time-selector')).toBeDefined();
    const shownSelection = dom.get('#trace-selector .shown-selection');
    const icons = shownSelection.findAll('.trace-icon');
    expect(icons.length).toBe(1);
    await checkTooltips(icons, ['Window Manager']);

    const errorMessageContainer = dom.get('.no-timeline-msg');
    errorMessageContainer.checkText('No timeline to show!');
    errorMessageContainer.checkText(
        'Only a single timestamp has been recorded.',
    );

    await checkNoTimelineNavigation();
  });

  it('processes active trace input and updates selected traces', async () => {
    await loadAllTraces();

    const nextEntryButton = dom.get(nextEntrySelector);
    const prevEntryButton = dom.get(prevEntrySelector);

    component.selectedTraces.set([getLoadedTrace(TraceType.SURFACE_FLINGER)]);
    component.selectedTracesFormControl.setValue([
      getLoadedTrace(TraceType.SURFACE_FLINGER),
    ]);
    await dom.whenStable();
    await checkActiveTraceSurfaceFlinger(nextEntryButton, prevEntryButton);

    // setting same trace as active does not affect selected traces
    await updateActiveTrace(TraceType.SURFACE_FLINGER);
    expectSelectedTraceTypes([TraceType.SURFACE_FLINGER]);
    await checkActiveTraceSurfaceFlinger(nextEntryButton, prevEntryButton);

    await updateActiveTrace(TraceType.SCREEN_RECORDING);
    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.SCREEN_RECORDING,
    ]);
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position110,
        BigInt(110),
    );

    await updateActiveTrace(TraceType.WINDOW_MANAGER);
    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.SCREEN_RECORDING,
      TraceType.WINDOW_MANAGER,
    ]);
    await checkActiveTraceWindowManager(nextEntryButton, prevEntryButton);

    await updateActiveTrace(TraceType.PROTO_LOG);
    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.SCREEN_RECORDING,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
    ]);
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position100,
        BigInt(100),
    );
    checkActiveTraceHasOneEntry(nextEntryButton, prevEntryButton);

    // setting active trace that is already selected does not affect selection
    await updateActiveTrace(TraceType.SCREEN_RECORDING);
    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.SCREEN_RECORDING,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
    ]);
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position110,
        BigInt(110),
    );
    checkActiveTraceHasOneEntry(nextEntryButton, prevEntryButton);
  });

  it('handles undefined active trace input', async () => {
    const traces =
        new TracesBuilder()
            .setTimestamps(TraceType.WM_TRANSITION, [time100, time110])
            .build();

    const timelineData = component.timelineData();
    await timelineData.initialize(traces, undefined, converter);
    timelineData.setPosition(position100);
    await dom.whenStable();
    const nextEntryButton = dom.get(nextEntrySelector);
    const prevEntryButton = dom.get(prevEntrySelector);
    expect(timelineData.getActiveTrace()).toBeUndefined();
    expect(timelineData.getCurrentPosition()?.timestamp.getValueNs())
        .toEqual(
            BigInt(100),
        );

    prevEntryButton.checkDisabled(true);
    nextEntryButton.checkDisabled(true);
  });

  it('handles ActiveTraceChanged event', async () => {
    await loadSfWmTraces();

    const nextEntryButton = dom.get(nextEntrySelector);
    const prevEntryButton = dom.get(prevEntrySelector);
    await checkActiveTraceSurfaceFlinger(nextEntryButton, prevEntryButton);

    // Initially both SF and WM are selected
    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);

    await dom.openMatSelect();
    const matOptions = dom.getMatSelectPanel().findAll('mat-option');
    await matOptions[1].click();
    expectSelectedTraceTypes([TraceType.SURFACE_FLINGER]);

    const spy = spyOn(assertDefined(component.miniTimeline()?.drawer), 'draw');
    await updateActiveTrace(TraceType.WINDOW_MANAGER);
    await checkActiveTraceWindowManager(nextEntryButton, prevEntryButton);
    expect(spy).toHaveBeenCalled();

    expectSelectedTraceTypes([
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);
  });

  it('updates trace selection using selector', async () => {
    const allTraceTypes = [
      TraceType.SEARCH,
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      TraceType.VIEW_CAPTURE,
    ];
    await loadAllTraces();
    const [spyQueryResult] = makeSearchTraceSpies(time100);
    const searchTrace = new TraceBuilder<QueryResult>()
                            .setEntries([spyQueryResult])
                            .setTimestamps([time100])
                            .setDescriptors(['test query', '0'])
                            .setType(TraceType.SEARCH)
                            .build();
    await component.onWinscopeEvent(new TraceAddRequest(searchTrace));
    expectSelectedTraceTypes(allTraceTypes);

    await dom.openMatSelect();

    const matOptions = dom.getMatSelectPanel().findAll('mat-option');
    await checkTooltips(Array.from(matOptions), [
      'test query, 0',
      'mock_screen_recording',
      'file descriptor',
      'file descriptor',
      'file descriptor',
      'Test Window, mock_view_capture',
    ]);
    matOptions[0].checkText('Search test query');
    const sfOption = matOptions[2];
    sfOption.checkText('Surface Flinger');
    expect(sfOption.getHTMLElement().ariaDisabled).toBe('true');
    for (const i of [1, 3, 4]) {
      expect(matOptions[i].getHTMLElement().ariaDisabled).toBe('false');
    }

    await matOptions[3].click();
    const expectedTypes = [
      TraceType.SEARCH,
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.PROTO_LOG,
      TraceType.VIEW_CAPTURE,
    ];
    expectSelectedTraceTypes(expectedTypes);
    const traceIcons =
        dom.findAll('#trace-selector .shown-selection .mat-icon').slice(1);
    traceIcons.forEach((el, index) => {
      const expectedType = expectedTypes[index];
      el.checkTextExact(TRACE_INFO[expectedType].icon);
    });
    await checkTooltips(traceIcons, [
      'Search test query',
      'Screen Recording mock_screen_recording',
      TRACE_INFO[TraceType.SURFACE_FLINGER].name,
      TRACE_INFO[TraceType.PROTO_LOG].name,
      'View Capture Test Window',
    ]);

    await matOptions[3].click();
    expectSelectedTraceTypes(allTraceTypes);
    const newIcons = dom.findAll('#trace-selector .shown-selection .mat-icon');
    expect(
        Array.from(newIcons).map((icon) => icon.getText()).slice(1),
        )
        .toEqual(allTraceTypes.map((type) => TRACE_INFO[type].icon));
  });

  it('update name and disables option for dumps', async () => {
    await loadAllTraces(false);
    await dom.openMatSelect();

    const matOptions = dom.getMatSelectPanel().findAll(
        '.mat-mdc-option');  // [WM, SF, SR, ProtoLog, VC]

    for (const i of [0, 2, 4]) {
      expect(matOptions[i].getHTMLElement().ariaDisabled).toBe('false');
    }
    for (const i of [1, 3]) {
      expect(matOptions[i].getHTMLElement().ariaDisabled).toBe('true');
    }
    matOptions[3].checkText('ProtoLog Dump');
    matOptions[4].checkText('View Capture Test Window');
  });

  it('next button disabled if no next entry', async () => {
    await loadSfWmTraces();
    const timelineData = component.timelineData();

    expect(timelineData.getCurrentPosition()?.timestamp.getValueNs())
        .toEqual(
            BigInt(100),
        );

    const nextEntryButton = dom.get(nextEntrySelector);
    nextEntryButton.checkDisabled(false);

    timelineData.setPosition(position90);
    await dom.markForCheckAndWaitStable();
    nextEntryButton.checkDisabled(false);

    timelineData.setPosition(position110);
    await dom.markForCheckAndWaitStable();
    nextEntryButton.checkDisabled(true);

    timelineData.setPosition(position112);
    await dom.markForCheckAndWaitStable();
    nextEntryButton.checkDisabled(true);
  });

  it('prev button disabled if no prev entry', async () => {
    await loadSfWmTraces();
    const timelineData = component.timelineData();

    expect(timelineData.getCurrentPosition()?.timestamp.getValueNs())
        .toEqual(
            BigInt(100),
        );
    const prevEntryButton = dom.get(prevEntrySelector);
    prevEntryButton.checkDisabled(true);

    timelineData.setPosition(position90);
    await dom.markForCheckAndWaitStable();
    prevEntryButton.checkDisabled(true);

    timelineData.setPosition(position110);
    await dom.markForCheckAndWaitStable();
    prevEntryButton.checkDisabled(false);

    timelineData.setPosition(position112);
    await dom.markForCheckAndWaitStable();
    prevEntryButton.checkDisabled(false);
  });

  it('next button enabled for different active viewers', async () => {
    await loadSfWmTraces();
    const nextEntryButton = dom.get(nextEntrySelector);
    nextEntryButton.checkDisabled(false);

    await updateActiveTrace(TraceType.WINDOW_MANAGER);
    nextEntryButton.checkDisabled(false);
  });

  it('changes timestamp on next entry button press', async () => {
    await loadSfWmTraces();

    expect(
        component.timelineData().getCurrentPosition()?.timestamp.getValueNs(),
        )
        .toBe(BigInt(100));
    const nextEntryButton = dom.get(nextEntrySelector);

    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position105,
        BigInt(110),
    );

    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position100,
        BigInt(110),
    );

    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position90,
        BigInt(100),
    );

    // No change when we are already on the last timestamp of the active trace
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position110,
        BigInt(110),
    );

    // No change when we are after the last entry of the active trace
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position112,
        BigInt(112),
    );
  });

  it('changes timestamp on previous entry button press', async () => {
    await loadSfWmTraces();

    expect(
        component.timelineData().getCurrentPosition()?.timestamp.getValueNs(),
        )
        .toBe(BigInt(100));
    const prevEntryButton = dom.get(prevEntrySelector);

    // In this state we are already on the first entry at timestamp 100, so
    // there is no entry to move to before and we just don't update the
    // timestamp
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position105,
        BigInt(105),
    );

    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position110,
        BigInt(100),
    );

    // Active entry here should be 110 so moving back means moving to 100.
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position112,
        BigInt(100),
    );

    // No change when we are already on the first timestamp of the active trace
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position100,
        BigInt(100),
    );

    // No change when we are before the first entry of the active trace
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position90,
        BigInt(90),
    );
  });

  it('performs expected action on arrow key press depending on input form focus',
     async () => {
       await loadSfWmTraces();

       const spyNextEntry = spyOn(component, 'moveToNextEntry');
       const spyPrevEntry = spyOn(component, 'moveToPreviousEntry');

       await dom.keydownArrowRight(true);
       expect(spyNextEntry).toHaveBeenCalled();

       const formElement = dom.get('.time-input input').getHTMLElement();
       const focusInEvent = new FocusEvent('focusin');
       Object.defineProperty(focusInEvent, 'target', {value: formElement});
       await dom.dispatchEventInDocument(focusInEvent);

       await dom.keydownArrowLeft(true);
       expect(spyPrevEntry).not.toHaveBeenCalled();

       const focusOutEvent = new FocusEvent('focusout');
       Object.defineProperty(focusOutEvent, 'target', {value: formElement});
       await dom.dispatchEventInDocument(focusOutEvent);

       await dom.keydownArrowLeft(true);
       expect(spyPrevEntry).toHaveBeenCalled();
     });

  it('updates position based on ns input field', async () => {
    await loadSfWmTraces();

    expect(
        component.timelineData().getCurrentPosition()?.timestamp.getValueNs(),
        )
        .toBe(BigInt(100));

    const timeInputField = dom.get('.time-input.nano');

    await testCurrentTimestampOnTimeInput(
        timeInputField,
        position105,
        '110 ns',
        BigInt(110),
    );

    await testCurrentTimestampOnTimeInput(
        timeInputField,
        position100,
        '110 ns',
        BigInt(110),
    );

    await testCurrentTimestampOnTimeInput(
        timeInputField,
        position90,
        '100 ns',
        BigInt(100),
    );

    // No change when we are already on the last timestamp of the active trace
    await testCurrentTimestampOnTimeInput(
        timeInputField,
        position110,
        '110 ns',
        BigInt(110),
    );

    // No change when we are after the last entry of the active trace
    await testCurrentTimestampOnTimeInput(
        timeInputField,
        position112,
        '112 ns',
        BigInt(112),
    );
  });

  it('treats small ns values as boottime and uses makeTimestampFromBootTimeNs',
     async () => {
       await loadSfWmTraces();

       const timeInputField = dom.get('.time-input.nano');
       const spy = spyOn(
                       component.timelineData().getTimestampConverter(),
                       'makeTimestampFromBootTimeNs',
                       )
                       .and.callThrough();

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position105,
           '10 ns',
           BigInt(90),
       );

       expect(spy).toHaveBeenCalledWith(BigInt(10));
     });

  it('updates position based on human time input field using date time format',
     async () => {
       await loadSfWmTraces();

       expect(
           component.timelineData()
               .getCurrentPosition()
               ?.timestamp.getValueNs(),
           )
           .toBe(BigInt(100));

       const timeInputField = dom.get('.time-input.human');

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position105,
           '1970-01-01, 00:00:00.000000110',
           BigInt(110),
       );

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position100,
           '1970-01-01, 00:00:00.000000110',
           BigInt(110),
       );

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position90,
           '1970-01-01, 00:00:00.000000100',
           BigInt(100),
       );

       // No change when we are already on the last timestamp of the active
       // trace
       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position110,
           '1970-01-01, 00:00:00.000000110',
           BigInt(110),
       );

       // No change when we are after the last entry of the active trace
       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position112,
           '1970-01-01, 00:00:00.000000112',
           BigInt(112),
       );
     });

  it('updates position based on human time input field using ISO timestamp format',
     async () => {
       await loadSfWmTraces();

       expect(
           component.timelineData().getCurrentPosition()?.timestamp.valueOf(),
           )
           .toBe(BigInt(100));

       const timeInputField = dom.get('.time-input.human');

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position90,
           '1970-01-01T00:00:00.000000100',
           BigInt(100),
       );
     });

  it('updates position based on human time input field using time-only format',
     async () => {
       await loadSfWmTraces();

       expect(
           component.timelineData().getCurrentPosition()?.timestamp.valueOf(),
           )
           .toBe(BigInt(100));

       const timeInputField = dom.get('.time-input.human');

       await testCurrentTimestampOnTimeInput(
           timeInputField,
           position105,
           '00:00:00.000000110',
           BigInt(110),
       );
     });

  it('sets initial zoom of mini timeline from first non-SR viewer to end of all traces',
     async () => {
       await loadAllTraces();
       expect(component.initialZoom).toEqual(new TimeRange(time100, time112));
     });

  it('stores manual trace deselection and applies on new load', async () => {
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      TraceType.VIEW_CAPTURE,
    ]);
    await dom.openMatSelect();
    await clickTraceFromSelectPanel(2);
    await clickTraceFromSelectPanel(3);
    await clickTraceFromSelectPanel(4);
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
    ]);

    const store = component.store();
    resetDom(store);
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
    ]);

    await dom.openMatSelect();
    await clickTraceFromSelectPanel(2);
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);

    resetDom(store);
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);
  });

  it('does not apply stored trace deselection on active trace', async () => {
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      TraceType.VIEW_CAPTURE,
    ]);
    await updateActiveTrace(TraceType.PROTO_LOG);
    await dom.openMatSelect();
    await clickTraceFromSelectPanel(1);
    await clickTraceFromSelectPanel(4);
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
    ]);

    const store = component.store();
    resetDom(store);
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
    ]);
  });

  it('does not apply stored trace deselection if only one timestamp available',
     async () => {
       await loadAllTraces();
       await updateActiveTrace(TraceType.PROTO_LOG);
       await dom.openMatSelect();
       await clickTraceFromSelectPanel(2);

       const store = component.store();
       resetDom(store);
       await loadTracesWithOneTimestamp();

       const shownSelection = dom.get('#trace-selector .shown-selection');
       const icons = shownSelection.findAll('.trace-icon');
       expect(icons.length).toBe(1);
       await checkTooltips(icons, ['Window Manager']);
     });

  it('does not store traces based on active view trace type', async () => {
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      TraceType.VIEW_CAPTURE,
    ]);
    await dom.openMatSelect();
    await clickTraceFromSelectPanel(3);
    await clickTraceFromSelectPanel(4);
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);
    await updateActiveTrace(TraceType.PROTO_LOG);
    await dom.whenStable();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
    ]);

    const store = component.store();
    resetDom(store);
    await loadAllTraces();
    expectSelectedTraceTypes([
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);
  });

  it('applies stored trace deselection between non-consecutive applicable sessions',
     async () => {
       await loadAllTraces();
       expectSelectedTraceTypes([
         TraceType.SCREEN_RECORDING,
         TraceType.SURFACE_FLINGER,
         TraceType.WINDOW_MANAGER,
         TraceType.PROTO_LOG,
         TraceType.VIEW_CAPTURE,
       ]);
       await dom.openMatSelect();
       await clickTraceFromSelectPanel(3);
       await clickTraceFromSelectPanel(4);
       expectSelectedTraceTypes([
         TraceType.SCREEN_RECORDING,
         TraceType.SURFACE_FLINGER,
         TraceType.WINDOW_MANAGER,
       ]);

       const store = component.store();
       resetDom(store);
       await loadSfWmTraces();
       expectSelectedTraceTypes([
         TraceType.SURFACE_FLINGER,
         TraceType.WINDOW_MANAGER,
       ]);

       resetDom(store);
       await loadAllTraces();
       expectSelectedTraceTypes([
         TraceType.SCREEN_RECORDING,
         TraceType.SURFACE_FLINGER,
         TraceType.WINDOW_MANAGER,
       ]);
     });

  it('shows all traces in new session that were not present (so not deselected) in previous session',
     async () => {
       await loadSfWmTraces();
       expectSelectedTraceTypes([
         TraceType.SURFACE_FLINGER,
         TraceType.WINDOW_MANAGER,
       ]);
       await dom.openMatSelect();
       await clickTraceFromSelectPanel(1);
       expectSelectedTraceTypes([TraceType.SURFACE_FLINGER]);

       const store = component.store();
       resetDom(store);
       await loadAllTraces();
       expectSelectedTraceTypes([
         TraceType.SCREEN_RECORDING,
         TraceType.SURFACE_FLINGER,
         TraceType.PROTO_LOG,
         TraceType.VIEW_CAPTURE,
       ]);
     });

  it('force closes trace selector on close from outside click', async () => {
    await loadAllTraces();
    await dom.openMatSelect();
    const matSelect = assertDefined(dom.findByDirective(MatSelect));
    const spy = spyOn(matSelect, 'close').and.callThrough();

    await dom.clickBackdrop();
    expect(spy).toHaveBeenCalled();

    spy.calls.reset();
    await dom.openMatSelect();
    expect(spy).not.toHaveBeenCalled();
  });

  it('toggles bookmark of current position', async () => {
    await loadSfWmTraces();
    const emitEventSpy = jasmine.createSpy('emitEvent');
    component.setEmitEvent(emitEventSpy);

    expect(component.bookmarks()).toEqual([]);
    expect(component.currentPositionBookmarked()).toBeFalse();

    const bookmarkIcon = await dom.findAndClick('.bookmark-icon');

    expect(component.bookmarks()).toEqual([time100]);
    expect(component.currentPositionBookmarked()).toBeTrue();
    let event = emitEventSpy.calls.mostRecent().args[0];
    expect(event).toBeInstanceOf(BookmarksChanged);
    expect(event.bookmarks).toEqual([time100]);

    await bookmarkIcon.click();
    expect(component.bookmarks()).toEqual([]);
    expect(component.currentPositionBookmarked()).toBeFalse();
    event = emitEventSpy.calls.mostRecent().args[0];
    expect(event).toBeInstanceOf(BookmarksChanged);
    expect(event.bookmarks).toEqual([]);
  });

  it('toggles same bookmark if click within range', async () => {
    await loadTracesWithLargeTimeRange();

    expect(component.bookmarks().length).toBe(0);

    await openContextMenu();
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(1);

    // click within marker y-pos, x-pos close enough to remove bookmark
    await openContextMenu(5);
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(0);

    await openContextMenu();
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(1);

    // click within marker y-pos, x-pos too large so new bookmark added
    await openContextMenu(20);
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(2);

    await openContextMenu(20);
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(1);

    // click below marker y-pos, x-pos now too large so new bookmark added
    await openContextMenu(5, true);
    await clickToggleBookmarkOption();
    expect(component.bookmarks().length).toBe(2);
  });

  it('removes all bookmarks', async () => {
    await loadSfWmTraces();
    const emitEventSpy = jasmine.createSpy('emitEvent');
    component.setEmitEvent(emitEventSpy);

    component.bookmarks.set([time100, time101, time112]);
    await dom.whenStable();

    await openContextMenu();
    await clickRemoveAllBookmarksOption();
    expect(component.bookmarks()).toEqual([]);
    const event = emitEventSpy.calls.mostRecent().args[0];
    expect(event).toBeInstanceOf(BookmarksChanged);
    expect(event.bookmarks).toEqual([]);
  });

  it('updates active trace then trace position on mini timeline click',
     async () => {
       await loadAllTraces();

       let firstEvent: WinscopeEvent|undefined;
       let activeTrace: Trace<unknown>|undefined;
       let position: TracePosition|undefined;
       let positionResolve: () => void;
       const positionPromise = new Promise<void>((resolve) => {
         positionResolve = resolve;
       });
       component.setEmitEvent(async (event: WinscopeEvent) => {
         if (!firstEvent) {
           expect(event).toBeInstanceOf(ActiveTraceChanged);
           firstEvent = event;
           activeTrace = (event as ActiveTraceChanged).trace;
         } else {
           expect(event).toBeInstanceOf(TracePositionUpdate);
           position = (event as TracePositionUpdate).position;
           positionResolve();
         }
       });
       const miniTimelineComponent = assertDefined(component.miniTimeline());
       const trace = assertDefined(
           component.timelineData().getTrace<HierarchyTreeNode>(
               TraceType.WINDOW_MANAGER),
       );
       spyOn(CanvasRenderingContext2D.prototype, 'isPointInPath')
           .and.returnValue(
               false,
           );
       spyOn(
           assertDefined(miniTimelineComponent.drawer),
           'getTraceClicked',
           )
           .and.returnValue(Promise.resolve(trace));
       const canvas = miniTimelineComponent.getCanvas();
       canvas.dispatchEvent(new MouseEvent('mousedown'));
       await dom.whenStable();
       await positionPromise;

       expect(activeTrace).toEqual(trace);
       expect(position).toBeDefined();
     });

  it('adds/removes trace and redraws timeline', async () => {
    await loadSfWmTraces();
    const initialTraces = component.sortedTraces().slice();

    await dom.openMatSelect();
    await dom.getMatSelectPanel().findAndClickByIndex('mat-option', 1);
    expectSelectedTraceTypes([TraceType.SURFACE_FLINGER]);

    const spy = spyOn(assertDefined(component.miniTimeline()?.drawer), 'draw');
    const trace = makeEmptyTrace<HierarchyTreeNode>(TraceType.SEARCH);

    await component.onWinscopeEvent(new TraceAddRequest(trace));
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(component.sortedTraces()).not.toEqual(initialTraces);
    expect(component.sortedTraces()[0]).toEqual(trace);
    expectSelectedTraceTypes([TraceType.SEARCH, TraceType.SURFACE_FLINGER]);

    await component.onWinscopeEvent(new TraceRemoveRequest(trace));
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(2);
    expect(component.sortedTraces()).toEqual(initialTraces);
    expectSelectedTraceTypes([TraceType.SURFACE_FLINGER]);
  });

  it('disables or enables timeline on winscope events', async () => {
    await loadSfWmTraces();
    checkTimelineEnabled();

    await component.onWinscopeEvent(new InitializeTraceSearchRequest());
    await dom.whenStable();
    checkTimelineDisabled();
    await component.onWinscopeEvent(new TraceSearchInitialized([]));
    await dom.whenStable();
    checkTimelineEnabled();

    await component.onWinscopeEvent(new TraceSearchRequest(''));
    await dom.whenStable();
    checkTimelineDisabled();
    await component.onWinscopeEvent(new TraceSearchCompleted());
    await dom.whenStable();
    checkTimelineEnabled();
  });

  it('does not handle arrow key presses if component disabled', async () => {
    await loadSfWmTraces();
    component.isDisabled.set(true);
    await dom.whenStable();
    await checkArrowPressesDisabled();
  });

  it('does not handle arrow key presses if current tab has log table and active trace matches current tab',
     async () => {
       await loadAllTraces();
       const mockViewer = {
         getTraces: () => {
           return [getLoadedTrace(TraceType.PROTO_LOG)];
         },
         getViewType: () => ViewType.TRACE_TAB,
       } as Viewer;
       await component.onWinscopeEvent(new TabbedViewSwitched(mockViewer));
       await dom.whenStable();
       await updateActiveTrace(TraceType.PROTO_LOG);
       await checkArrowPressesDisabled();
     });

  it('redraws both timelines on scroll', async () => {
    await loadSfWmTraces();
    await openExpandedTimeline();
    dom.get('single-timeline').getHTMLElement().style.maxWidth = '500px';
    dom.markForCheck();
    dom.detectChanges();
    await dom.whenStable();
    await dom.whenRenderingDone();

    const drawRectSpies =
        dom.findAllByDirective(DefaultTimelineRowComponent).map((row) => {
          return spyOn(row.canvasDrawer, 'drawRect');
        });
    const miniDrawSpy = spyOn(
        assertDefined(component.miniTimeline()?.drawer),
        'draw',
    );

    // scroll from expanded timeline
    const wheelEvent = new WheelEvent('wheel');
    spyOnProperty(wheelEvent, 'deltaY').and.returnValue(-200);
    spyOnProperty(wheelEvent, 'deltaX').and.returnValue(0);
    spyOnProperty(wheelEvent, 'y').and.returnValue(10);
    dispatchEventAndDetectChanges(dom.get('single-timeline'), wheelEvent);
    expect(
        drawRectSpies.reduce(
            (tot, spy) => {
              return (tot += spy.calls.count());
            },
            0),
        )
        .toEqual(5);  // 3 entries total + 2 selected
    expect(miniDrawSpy)
        .toHaveBeenCalledTimes(1);  // all on one canvas so spy called once

    // scroll from mini timeline
    await dom.whenRenderingDone();
    drawRectSpies.forEach((spy) => spy.calls.reset());
    miniDrawSpy.calls.reset();
    spyOnProperty(wheelEvent, 'target')
        .and.returnValue(
            dom.get('#mini-timeline-canvas').getHTMLElement(),
        );

    dispatchEventAndDetectChanges(dom.get('mini-timeline'), wheelEvent);
    expect(
        drawRectSpies.reduce(
            (tot, spy) => {
              return (tot += spy.calls.count());
            },
            0),
        )
        .toEqual(4);  // 2 entries total + 2 selected
    expect(miniDrawSpy).toHaveBeenCalledTimes(1);
    await dom.whenRenderingDone();
  });

  it('redraws both timelines on new position from expanded timeline click',
     async () => {
       await loadSfWmTraces();
       await dom.whenRenderingDone();
       await openExpandedTimeline();
       await dom.whenRenderingDone();

       const drawRectSpies =
           dom.findAllByDirective(DefaultTimelineRowComponent).map((row) => {
             return spyOn(row.canvasDrawer, 'drawRect');
           });
       const miniDrawSpy = spyOn(
           assertDefined(component.miniTimeline()?.drawer),
           'draw',
       );

       const clickEvent = new MouseEvent('mousedown');
       spyOnProperty(clickEvent, 'offsetX').and.returnValue(0);
       spyOnProperty(clickEvent, 'offsetY').and.returnValue(0);
       dispatchEventAndDetectChanges(
           dom.get('single-timeline #canvas'),
           clickEvent,
       );
       expect(
           drawRectSpies.reduce(
               (tot, spy) => {
                 return (tot += spy.calls.count());
               },
               0),
           )
           .toEqual(3);  // redraws SF timeline row
       expect(miniDrawSpy)
           .toHaveBeenCalledTimes(1);  // all on one canvas so spy called once
     });

  it('does not show screen recording content in expanded timeline overlay',
     async () => {
       await loadSfWmTraces();
       await openExpandedTimeline();
       expect(dom.find('#video-content')).toBeUndefined();
     });

  it('shows screen recording placeholder in expanded timeline overlay',
     async () => {
       spyOn(
           component.timelineData(),
           'searchCorrespondingScreenRecordingTimeSeconds',
           )
           .and.returnValue(undefined);
       await loadAllTraces();
       await openExpandedTimeline();
       await dom.whenRenderingDone();
       dom.get('.no-video-message')
           .checkText('No screen recording frame to show');
     });

  it('shows screen recording video in expanded timeline overlay', async () => {
    await loadAllTraces();
    await openExpandedTimeline();
    await dom.whenRenderingDone();
    expect(dom.find('#video-content #video')).toBeDefined();
    expect(dom.find('#frameCanvasElementTimeline')).toBeUndefined();
  });

  it('shows screen recording canvas in expanded timeline overlay', async () => {
    await loadAllTraces();
    await openExpandedTimeline();
    await dom.whenRenderingDone();

    const frame = jasmine.createSpyObj<ImageBitmap>('frame', [], {
      width: 4,
      height: 10,
    });
    const canvasEntry = new CanvasEntry(frame);
    const drawSpy = spyOn(canvasEntry.frame, 'tryDrawOnCanvas');
    const mockSrEntry = jasmine.createSpyObj<
        TraceEntry<MediaBasedTraceEntry, Promise<CanvasEntry>>>(
        'entry', ['getValue']);
    mockSrEntry.getValue.and.returnValue(Promise.resolve(canvasEntry));

    await component.onWinscopeEvent(
        new TracePositionUpdate(position110, undefined, {
          trace: undefined,
          seek: time110,
          screenRecording: mockSrEntry,
        }),
    );
    await dom.whenStable();
    expect(dom.find('#video-content #video')).toBeUndefined();
    expect(dom.find('#frameCanvasElementTimeline')).toBeDefined();
    expect(drawSpy).toHaveBeenCalledTimes(1);

    await component.onWinscopeEvent(
        new TracePositionUpdate(position110, undefined),
    );
    await dom.whenStable();
    expect(dom.find('#video-content #video')).toBeDefined();
    expect(dom.find('#frameCanvasElementTimeline')).toBeUndefined();
  });

  it('updates seek position based on trace position update', async () => {
    await loadAllTraces();
    expect(component.getCurrentTracePosition().timestamp).toEqual(time100);

    await component.onWinscopeEvent(
        new TracePositionUpdate(position100, undefined, {
          trace: undefined,
          seek: time112,
          screenRecording: undefined,
        }),
    );
    expect(component.getCurrentTracePosition().timestamp).toEqual(time112);

    await component.onWinscopeEvent(
        new TracePositionUpdate(position100, undefined),
    );
    expect(component.getCurrentTracePosition().timestamp).toEqual(time100);
  });

  it('shows hover timestamp', async () => {
    await loadSfWmTraces();
    const hoverPreview = dom.get('.hover-preview').getHTMLElement();
    expect(hoverPreview.style.display).toBe('none');

    const ts = converter.makeTimestampFromRealNs(BigInt(5025789000000));
    const miniTimeline = assertDefined(component.miniTimeline());
    miniTimeline.onHoverPositionUpdate.emit({posX: 10, ts, xRatio: 0.1});
    await dom.whenStable();

    expect(hoverPreview.style.display).not.toBe('none');
    const hoverTs = dom.get('.hover-timestamp');
    hoverTs.checkTextExact('01:23:45.789');
    expect(dom.find('#thumbnail-video')).toBeUndefined();
  });

  it('shows hover video thumbnail', async () => {
    await setUpMockThumbnail();

    const hoverPreview = dom.get('.hover-preview').getHTMLElement();
    expect(hoverPreview.style.display).toBe('none');

    const miniTimeline = assertDefined(component.miniTimeline());
    miniTimeline.onHoverPositionUpdate.emit({
      posX: 10,
      ts: time105,
      xRatio: 0.5,
    });
    await dom.whenStable();

    expect(hoverPreview.style.display).not.toBe('none');
    const thumbnailExact = dom.get('#thumbnail-video').getHTMLElement();
    expect(thumbnailExact.style.width).toEqual('150px');
    expect(thumbnailExact.style.height).toEqual('300px');

    await openExpandedTimeline();
    expect(dom.find('#thumbnail-video')).toBeUndefined();
  });

  it('passes correct seek direction to drawFrame when scrubbing', async () => {
    const mockThumbnail = await setUpMockThumbnail();
    const miniTimeline = assertDefined(component.miniTimeline());

    miniTimeline.onHoverPositionUpdate.emit({
      posX: 10,
      ts: time105,
      xRatio: 0.5,
    });
    await dom.whenStable();

    miniTimeline.onHoverPositionUpdate.emit({
      posX: 15,
      ts: time110,
      xRatio: 0.7,
    });
    await dom.whenStable();
    const element =
        dom.get('#thumbnail-video').getHTMLElement<HTMLCanvasElement>();
    expect(mockThumbnail.drawFrame)
        .toHaveBeenCalledWith(
            element,
            1,
            SeekDirection.FORWARDS,
        );

    miniTimeline.onHoverPositionUpdate.emit({
      posX: 5,
      ts: time100,
      xRatio: 0.2,
    });
    await dom.whenStable();
    expect(mockThumbnail.drawFrame)
        .toHaveBeenCalledWith(
            element,
            0,
            SeekDirection.BACKWARDS,
        );
  });

  it('bypasses debounce for cached frames and applies it for uncached ones',
     async () => {
       const mockThumbnail = await setUpMockThumbnail();
       mockThumbnail.isFrameCached.and.callFake((index: number) => index === 1);

       const miniTimeline = assertDefined(component.miniTimeline());

       miniTimeline.onHoverPositionUpdate.emit({
         posX: 10,
         ts: time105,
         xRatio: 0.5,
       });
       expect(component.hoverPositionDebounced()?.ts).toEqual(time105);

       miniTimeline.onHoverPositionUpdate.emit({
         posX: 20,
         ts: time110,
         xRatio: 0.8,
       });
       await new Timer(5, 5).sleepMs();
       expect(component.hoverPositionDebounced()?.ts).not.toEqual(time110);

       await new Timer(80, 80).sleepMs();
       expect(component.hoverPositionDebounced()?.ts).toEqual(time110);
     });

  it('displays slow frame loading banner only when drawing exceeds 250ms',
     async () => {
       let resolveDrawPromise: (val: boolean) => void = () => {};
       const mockThumbnail = await setUpMockThumbnail();

       mockThumbnail.drawFrame.and.returnValue(
           new Promise<boolean>((resolve) => {
             resolveDrawPromise = resolve;
           }),
       );

       const miniTimeline = assertDefined(component.miniTimeline());
       miniTimeline.onHoverPositionUpdate.emit({
         posX: 10,
         ts: time105,
         xRatio: 0.5,
       });
       expect(dom.find('.slow-frame-loading-banner')).toBeUndefined();

       await new Timer(260, 260).sleepMs();
       expect(dom.find('.slow-frame-loading-banner')).toBeDefined();

       resolveDrawPromise(true);
       await dom.whenStable();
       expect(dom.find('.slow-frame-loading-banner')).toBeUndefined();
     });

  describe('playback controls', () => {
    let emitEventSpy: jasmine.Spy;

    beforeEach(async () => {
      dom.setComponentInput('initialTabTraceType', TraceType.SURFACE_FLINGER);
      await loadSfWmTraces();
      emitEventSpy = jasmine.createSpy('emitEvent');
      component.setEmitEvent(emitEventSpy);
    });

    it('disables timeline component on playback initialization', async () => {
      component.playbackState.set(PlaybackState.PAUSED);
      await dom.whenStable();
      await dom.keydownSpace();
      expect(component.isDisabled()).toEqual(true);
    });

    it('starts playback on space click', async () => {
      component.playbackState.set(PlaybackState.PAUSED);
      await dom.whenStable();
      await dom.keydownSpace();
      expect(emitEventSpy).toHaveBeenCalledTimes(1);
      expect(emitEventSpy)
          .toHaveBeenCalledWith(
              new PlaybackStateChangeRequest(
                  TraceType.SURFACE_FLINGER,
                  PlaybackState.FORWARDS,
                  0,
                  ),
          );
    });

    it('starts playback backwards on space click if previously playing backwards',
       async () => {
         await component.onWinscopeEvent(
             new PlaybackStateChangeHandled(PlaybackState.BACKWARDS),
         );
         await component.onWinscopeEvent(
             new PlaybackStateChangeHandled(PlaybackState.PAUSED),
         );
         await dom.whenStable();

         await dom.keydownSpace();
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         expect(emitEventSpy)
             .toHaveBeenCalledWith(
                 new PlaybackStateChangeRequest(
                     TraceType.SURFACE_FLINGER,
                     PlaybackState.BACKWARDS,
                     0,
                     ),
             );
       });

    it('stops playback on space click if already playing', async () => {
      component.playbackState.set(PlaybackState.FORWARDS);
      await dom.whenStable();
      await dom.keydownSpace();
      expect(emitEventSpy).toHaveBeenCalledTimes(1);
      expect(emitEventSpy)
          .toHaveBeenCalledWith(
              new PlaybackStateChangeRequest(
                  TraceType.SURFACE_FLINGER,
                  PlaybackState.PAUSED,
                  ),
          );
    });

    it('starts playing backwards on media track previous click', async () => {
      await dom.keydownMediaTrackPrevious(true);
      expect(emitEventSpy).toHaveBeenCalledTimes(1);
      expect(emitEventSpy)
          .toHaveBeenCalledWith(
              new PlaybackStateChangeRequest(
                  TraceType.SURFACE_FLINGER,
                  PlaybackState.BACKWARDS,
                  0,
                  ),
          );
    });

    it('changes playback direction to backwards on media track previous click',
       async () => {
         component.playbackState.set(PlaybackState.FORWARDS);
         await dom.whenStable();
         await dom.keydownMediaTrackPrevious(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         expect(emitEventSpy)
             .toHaveBeenCalledWith(
                 new PlaybackStateChangeRequest(
                     TraceType.SURFACE_FLINGER,
                     PlaybackState.BACKWARDS,
                     0,
                     ),
             );
       });

    it('does not send event on media track previous click if already playing backwards',
       async () => {
         await dom.keydownMediaTrackPrevious(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         await dom.keydownMediaTrackPrevious(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
       });

    it('starts playing forwards on media track next click', async () => {
      await dom.keydownMediaTrackNext(true);
      expect(emitEventSpy).toHaveBeenCalledTimes(1);
      expect(emitEventSpy)
          .toHaveBeenCalledWith(
              new PlaybackStateChangeRequest(
                  TraceType.SURFACE_FLINGER,
                  PlaybackState.FORWARDS,
                  0,
                  ),
          );
    });

    it('changes playback direction to forwards on media track next click',
       async () => {
         component.playbackState.set(PlaybackState.BACKWARDS);
         await dom.whenStable();
         await dom.keydownMediaTrackNext(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         expect(emitEventSpy)
             .toHaveBeenCalledWith(
                 new PlaybackStateChangeRequest(
                     TraceType.SURFACE_FLINGER,
                     PlaybackState.FORWARDS,
                     0,
                     ),
             );
       });

    it('does not send event on media track next click if already playing backwards',
       async () => {
         await dom.keydownMediaTrackNext(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         await dom.keydownMediaTrackNext(true);
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
       });

    it('does not handle arrow key presses if playback is playing', async () => {
      component.playbackState.set(PlaybackState.FORWARDS);
      await dom.whenStable();
      await checkArrowPressesDisabled();
    });

    it('prev and next button disabled on playback active', async () => {
      await updateActiveTrace(TraceType.WINDOW_MANAGER);
      const prevEntryButton = dom.get(prevEntrySelector);
      const nextEntryButton = dom.get(nextEntrySelector);
      await nextEntryButton.click();
      prevEntryButton.checkDisabled(false);
      nextEntryButton.checkDisabled(false);

      component.playbackState.set(PlaybackState.FORWARDS);
      await dom.markForCheckAndWaitStable();
      prevEntryButton.checkDisabled(true);
      nextEntryButton.checkDisabled(true);

      component.playbackState.set(PlaybackState.PAUSED);
      await dom.markForCheckAndWaitStable();
      prevEntryButton.checkDisabled(false);
      nextEntryButton.checkDisabled(false);
    });

    it('emits PlaybackSpeedChange event', async () => {
      const emitEventSpy = jasmine.createSpy('emitEvent');
      component.setEmitEvent(emitEventSpy);

      await dom.openMatSelect();
      const selectPanel = dom.getMatSelectPanel();
      await selectPanel.clickByIndexAndWaitStable('mat-option', 3);
      const event = emitEventSpy.calls.mostRecent().args[0];
      expect(emitEventSpy).toHaveBeenCalledTimes(1);
      expect(event).toBeInstanceOf(PlaybackSpeedChange);
    });

    it('handles PlaybackStateChangeHandled event', async () => {
      const emitEventSpy = jasmine.createSpy('emitEvent');
      component.setEmitEvent(emitEventSpy);

      await dom.findAndClick('playback-controls #start-playback-button');
      const event = emitEventSpy.calls.mostRecent().args[0];
      expect(event.state).toEqual(PlaybackState.FORWARDS);
      await component.onWinscopeEvent(
          new PlaybackStateChangeHandled(event.state),
      );
      await dom.whenStable();
      expect(component.playbackState()).toEqual(event.state);
    });

    it('emits PlaybackStateChangeRequest event on a playback button clicked',
       async () => {
         const emitEventSpy = jasmine.createSpy('emitEvent');
         component.setEmitEvent(emitEventSpy);

         await dom.findAndClick('playback-controls #start-playback-button');
         expect(emitEventSpy).toHaveBeenCalledTimes(1);
         const event = emitEventSpy.calls.mostRecent().args[0];
         expect(event).toBeInstanceOf(PlaybackStateChangeRequest);
         expect(event.state).toEqual(PlaybackState.FORWARDS);
         expect(event.traceType).toEqual(TraceType.SURFACE_FLINGER);
       });

    it('emits PlaybackStateChangeRequest on position update during playback',
       async () => {
         const emitEventSpy = jasmine.createSpy('emitEvent');
         component.setEmitEvent(emitEventSpy);

         await component.onWinscopeEvent(
             new PlaybackStateChangeHandled(PlaybackState.BACKWARDS),
         );
         await component.updatePosition(TracePosition.fromTimestamp(time110));
         expect(emitEventSpy)
             .toHaveBeenCalledOnceWith(
                 new PlaybackStateChangeRequest(
                     TraceType.SURFACE_FLINGER,
                     PlaybackState.BACKWARDS,
                     1,
                     ),
             );
       });

    it('emits PlaybackStateChangeRequest event with current index of trace',
       async () => {
         await checkIndexOfStateChangeRequest(1, 1);
       });

    it('emits PlaybackStateChangeRequest event with first index of trace if no current entry found',
       async () => {
         await checkIndexOfStateChangeRequest(undefined, 0);
       });

    async function checkIndexOfStateChangeRequest(
        currentIndex: number|undefined,
        expectedIndex: number,
    ) {
      const emitEventSpy = jasmine.createSpy('emitEvent');
      component.setEmitEvent(emitEventSpy);

      const trace = assertDefined(
          component.allTraces().getTrace<HierarchyTreeNode>(
              TraceType.SURFACE_FLINGER),
      );
      spyOn(component.timelineData(), 'findCurrentEntryFor')
          .withArgs(trace)
          .and.returnValue(
              currentIndex !== undefined ? trace.getEntry(currentIndex) :
                                           undefined,
          );

      await dom.findAndClick('playback-controls #start-playback-button');
      const event = emitEventSpy.calls.mostRecent().args[0];
      expect(event.currentTraceIndex).toEqual(expectedIndex);
    }
  });

  async function loadSfWmTraces(c = component, domHelper = dom) {
    const traces =
        new TracesBuilder()
            .setTimestamps(TraceType.SURFACE_FLINGER, [time100, time110])
            .setTimestamps(
                TraceType.WINDOW_MANAGER,
                [
                  time90,
                  time101,
                  time110,
                  time112,
                ])
            .build();

    const timelineData = c.timelineData();
    await timelineData.initialize(traces, undefined, converter);
    timelineData.setPosition(position100);
    const allTraces = new Traces();
    c.timelineData().getTraces().forEach((trace) => {
      allTraces.addTrace(trace);
    });
    domHelper.setComponentInput('allTraces', allTraces);
    await domHelper.whenStable();
  }

  async function loadAllTraces(
      loadAllTraces = true,
      srTrace?: Trace<MediaBasedTraceEntry>,
  ) {
    const builder =
        new TracesBuilder()
            .setTimestamps(TraceType.SURFACE_FLINGER, [time100, time110])
            .setTimestamps(
                TraceType.WINDOW_MANAGER,
                [
                  time90,
                  time101,
                  time110,
                  time112,
                ])
            .setTimestamps(TraceType.PROTO_LOG, [time100])
            .setTimestamps(
                TraceType.VIEW_CAPTURE,
                [time100],
                ['Test Window', 'mock_view_capture'],
            );
    if (srTrace === undefined) {
      builder
          .setTimestamps(
              TraceType.SCREEN_RECORDING,
              [time110],
              ['mock_screen_recording'],
              )
          .setEntries(TraceType.SCREEN_RECORDING, [
            new VideoEntry(new Blob([], {type: 'video/mp4'}), 0),
          ]);
    }

    const traces = builder.build();

    if (srTrace !== undefined) {
      traces.addTrace(srTrace);
    }

    let timelineDataTraces: Traces;
    if (loadAllTraces) {
      timelineDataTraces = traces;
    } else {
      timelineDataTraces = new Traces();
      traces.forEachTrace((trace) => {
        if (trace.type !== TraceType.PROTO_LOG) {
          timelineDataTraces.addTrace(trace);
        }
      });
    }

    await component.timelineData().initialize(
        timelineDataTraces, undefined, converter);
    dom.setComponentInput('allTraces', traces);
    await dom.whenStable();
  }

  async function loadTracesWithLargeTimeRange() {
    const traces = new TracesBuilder()
                       .setTimestamps(
                           TraceType.SURFACE_FLINGER,
                           [
                             time100,
                             time2000,
                             time3000,
                             time4000,
                           ])
                       .setTimestamps(
                           TraceType.WINDOW_MANAGER,
                           [
                             time2000,
                             time4000,
                             time6000,
                             time8000,
                           ])
                       .build();

    const timelineData = component.timelineData();
    await timelineData.initialize(traces, undefined, converter);
    timelineData.setPosition(position100);
    const allTraces = new Traces();
    component.timelineData().getTraces().forEach((trace) => {
      allTraces.addTrace(trace);
    });
    dom.setComponentInput('allTraces', allTraces);
    await dom.whenStable();
  }

  function getLoadedTrace(type: TraceType): Trace<unknown> {
    const timelineData = component.timelineData();
    return assertDefined(timelineData.getTrace(type));
  }

  async function loadTracesWithOneTimestamp(c = component, domHelper = dom) {
    const traces = new TracesBuilder()
                       .setTimestamps(TraceType.SURFACE_FLINGER, [])
                       .setTimestamps(TraceType.WINDOW_MANAGER, [time100])
                       .build();
    await c.timelineData().initialize(traces, undefined, converter);
    domHelper.setComponentInput('allTraces', traces);
    await domHelper.whenStable();
  }

  async function updateActiveTrace(type: TraceType) {
    const trace = getLoadedTrace(type);
    component.timelineData().trySetActiveTrace(trace);
    await component.onWinscopeEvent(new ActiveTraceChanged(trace));
    await dom.whenStable();
  }

  function expectSelectedTraceTypes(
      expected: TraceType[],
      c: TimelineComponent = component,
  ) {
    const actualSelected = c.selectedTraces().map((trace) => trace.type);
    expect(actualSelected).toEqual(expected);

    const actualFormControl = c.selectedTracesFormControl.value?.map(
        (trace) => trace.type,
    );
    expect(actualFormControl).toEqual(expected);
  }

  async function testCurrentTimestampOnButtonClick(
      button: DOMTestHelper<TimelineComponent>,
      pos: TracePosition,
      expectedNs: bigint,
  ) {
    const timelineData = component.timelineData();
    timelineData.setPosition(pos);
    await dom.markForCheckAndWaitStable();
    await button.click();
    expect(timelineData.getCurrentPosition()?.timestamp.getValueNs())
        .toEqual(
            expectedNs,
        );
  }

  async function testCurrentTimestampOnTimeInput(
      inputField: DOMTestHelper<TimelineComponent>,
      pos: TracePosition,
      textInput: string,
      expectedNs: bigint,
  ) {
    const timelineData = component.timelineData();
    timelineData.setPosition(pos);
    await dom.whenStable();

    inputField.updateValue(textInput);
    await inputField.dispatchEvent(new Event('change'));

    expect(timelineData.getCurrentPosition()?.timestamp.getValueNs())
        .toEqual(
            expectedNs,
        );
  }

  async function clickTraceFromSelectPanel(index: number) {
    await dom.getMatSelectPanel().findAndClickByIndex('mat-option', index);
  }

  async function checkActiveTraceSurfaceFlinger(
      nextEntryButton: DOMTestHelper<TimelineComponent>,
      prevEntryButton: DOMTestHelper<TimelineComponent>,
  ) {
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position110,
        BigInt(100),
    );
    prevEntryButton.checkDisabled(true);
    nextEntryButton.checkDisabled(false);
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position100,
        BigInt(110),
    );
    prevEntryButton.checkDisabled(false);
    nextEntryButton.checkDisabled(true);
  }

  async function checkActiveTraceWindowManager(
      nextEntryButton: DOMTestHelper<TimelineComponent>,
      prevEntryButton: DOMTestHelper<TimelineComponent>,
  ) {
    await testCurrentTimestampOnButtonClick(
        prevEntryButton,
        position90,
        BigInt(90),
    );
    prevEntryButton.checkDisabled(true);
    nextEntryButton.checkDisabled(false);
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position90,
        BigInt(101),
    );
    prevEntryButton.checkDisabled(false);
    nextEntryButton.checkDisabled(false);
    await testCurrentTimestampOnButtonClick(
        nextEntryButton,
        position110,
        BigInt(112),
    );
    prevEntryButton.checkDisabled(false);
    nextEntryButton.checkDisabled(true);
  }

  function checkActiveTraceHasOneEntry(
      nextEntryButton: DOMTestHelper<TimelineComponent>,
      prevEntryButton: DOMTestHelper<TimelineComponent>,
  ) {
    prevEntryButton.checkDisabled(true);
    nextEntryButton.checkDisabled(true);
  }

  async function checkNoTimelineNavigation() {
    // no expand button
    expect(dom.find(`.${component.TOGGLE_BUTTON_CLASS}`)).toBeUndefined();

    // no timelines shown
    const miniTimelineElement = dom.findByDirective(MiniTimelineComponent);
    expect(miniTimelineElement).toBeUndefined();

    // arrow key presses don't do anything
    const spyNextEntry = spyOn(component, 'moveToNextEntry');
    const spyPrevEntry = spyOn(component, 'moveToPreviousEntry');

    await dom.keydownArrowRight(true);
    expect(spyNextEntry).not.toHaveBeenCalled();

    await dom.keydownArrowLeft(true);
    expect(spyPrevEntry).not.toHaveBeenCalled();
  }

  async function openContextMenu(xOffset = 0, clickBelowMarker = false) {
    const miniTimelineCanvas = dom.get('#mini-timeline-canvas');
    const canvasEl = miniTimelineCanvas.getHTMLElement();
    const yOffset = clickBelowMarker ?
        assertDefined(component.miniTimeline()?.drawer?.getHeight()) / 6 + 1 :
        0;

    const event = new MouseEvent('contextmenu');
    spyOnProperty(event, 'offsetX')
        .and.returnValue(
            canvasEl.offsetLeft + canvasEl.offsetWidth / 2 + xOffset,
        );
    spyOnProperty(event, 'offsetY')
        .and.returnValue(
            canvasEl.offsetTop + yOffset,
        );
    await miniTimelineCanvas.dispatchEvent(event);
  }

  async function clickToggleBookmarkOption() {
    const menu = dom.getInDocument('.context-menu');
    await menu.findAndClick('.context-menu-item');
  }

  async function clickRemoveAllBookmarksOption() {
    const menu = dom.getInDocument('.context-menu');
    await menu.findAndClickByIndex('.context-menu-item', 1);
  }

  function checkTimelineEnabled() {
    expect(dom.find('.disabled-component')).toBeUndefined();
    expect(dom.find('.disabled-message')).toBeUndefined();
  }

  function checkTimelineDisabled() {
    expect(dom.find('.disabled-component')).toBeDefined();
    expect(dom.find('.disabled-message')).toBeDefined();
  }

  async function checkArrowPressesDisabled() {
    const spyNextEntry = spyOn(component, 'moveToNextEntry');
    const spyPrevEntry = spyOn(component, 'moveToPreviousEntry');

    await dom.keydownArrowRight(true);
    expect(spyNextEntry).not.toHaveBeenCalled();

    await dom.keydownArrowLeft(true);
    expect(spyPrevEntry).not.toHaveBeenCalled();
  }

  async function openExpandedTimeline() {
    await dom.findAndClick(`.${component.TOGGLE_BUTTON_CLASS}`);
  }

  async function setUpMockThumbnail() {
    const mockThumbnail = jasmine.createSpyObj<Thumbnail>('thumbnail', [
      'getThumbWidth',
      'getThumbHeight',
      'drawFrame',
      'isFrameCached',
    ]);
    mockThumbnail.getThumbWidth.and.returnValue(Promise.resolve(150));
    mockThumbnail.getThumbHeight.and.returnValue(Promise.resolve(300));
    mockThumbnail.drawFrame.and.returnValue(Promise.resolve(true));
    mockThumbnail.isFrameCached.and.returnValue(true);

    const entry = new VideoEntry(
        new Blob([], {type: 'video/mp4'}),
        0,
        mockThumbnail,
    );
    const srTrace = new TraceBuilder<MediaBasedTraceEntry>()
                        .setType(TraceType.SCREEN_RECORDING)
                        .setDescriptors(['mock_screen_recording'])
                        .setTimestamps([time100, time105, time110])
                        .setEntries([entry, entry, entry])
                        .build();
    await loadAllTraces(undefined, srTrace);
    await dom.whenStable();

    return mockThumbnail;
  }

  function dispatchEventAndDetectChanges(
      domHelper: DOMTestHelper<unknown>,
      event: Event,
  ) {
    domHelper.getHTMLElement().dispatchEvent(event);
    domHelper.detectChanges();
  }

  function resetDom(store: Store) {
    const fixture = TestBed.createComponent(TimelineComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('timelineData', new TimelineData());
    dom.setComponentInput('allTraces', new Traces());
    dom.setComponentInput('store', store);
  }
});

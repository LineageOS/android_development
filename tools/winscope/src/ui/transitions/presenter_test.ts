/*
 * Copyright (C) 2024 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANYf KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {assertDefined} from '@common/assert';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {Timestamp} from '@common/time/time';
import {Timer} from '@common/time/timer';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {SetFormatters} from '@parsers/operations/set_formatters';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {TransitionStatus} from '@trace/transitions/status';
import {TransitionColumnType} from '@trace/transitions/transition_column_type';

import {ParserBuilder} from '@trace_api/testing/parser_builder';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {Trace} from '@trace_api/trace';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {NotifyLogViewCallbackType} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {AbstractLogViewerPresenterTest} from '@ui/shared/log/testing/abstract_log_viewer_presenter_test';
import {
  ClickableProperty,
  LogHeader,
  UiDataLog,
} from '@ui/shared/log/ui_data_log';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

import {Presenter} from './presenter';
import {UiData} from './ui_data';

class PresenterTransitionsTest extends AbstractLogViewerPresenterTest<UiData> {
  override readonly expectedHeaders = [
    {
      header: new LogHeader({
        name: 'Id',
        cssClass: 'transition-id right-align',
        columnType: TransitionColumnType.ID,
      }),
    },
    {
      header: new LogHeader(
        {
          name: 'Type',
          cssClass: 'transition-type',
          canFilterBySingleOption: true,
          columnType: TransitionColumnType.TYPE,
        },
        new LogSelectFilter(Array.from({length: 3}, () => '')),
      ),
      options: ['NONE', 'OPEN', 'TO_FRONT'],
    },
    {
      header: new LogHeader({
        name: 'Send Time',
        cssClass: 'send-time time',
        columnType: TransitionColumnType.SEND_TIME,
      }),
    },
    {
      header: new LogHeader({
        name: 'Dispatch Time',
        cssClass: 'dispatch-time time',
        columnType: TransitionColumnType.DISPATCH_TIME,
      }),
    },
    {
      header: new LogHeader({
        name: 'Play Duration',
        cssClass: 'duration right-align',
        columnType: TransitionColumnType.DURATION,
      }),
    },
    {
      header: new LogHeader(
        {
          name: 'Handler',
          cssClass: 'handler',
          canFilterBySingleOption: true,
          columnType: TransitionColumnType.HANDLER,
        },
        new LogSelectFilter(Array.from({length: 3}, () => '')),
      ),
      options: [
        'N/A',
        'com.android.wm.shell.recents.RecentsTransitionHandler',
        'com.android.wm.shell.transition.DefaultMixedHandler',
      ],
    },
    {
      header: new LogHeader(
        {
          name: 'Participants',
          cssClass: 'participants',
          columnType: TransitionColumnType.PARTICIPANTS,
        },
        new LogSelectFilter(
          Array.from({length: 12}, () => ''),
          true,
          '250',
          '100%',
        ),
      ),
      options: [
        '47',
        '67',
        '398',
        '471',
        '472',
        '489',
        '0xc3df4d',
        '0x5ba3da0',
        '0x97b5518',
        '0xa884527',
        '0xb887160',
        '0xc5f6ee4',
      ],
    },
    {
      header: new LogHeader(
        {
          name: 'Flags',
          cssClass: 'flags',
          columnType: TransitionColumnType.FLAGS,
        },
        new LogSelectFilter(
          Array.from({length: 3}, () => ''),
          true,
          '250',
          '100%',
        ),
      ),
      options: ['N/A', 'TRANSIT_FLAG_IS_RECENTS', '0x0'],
    },
    {
      header: new LogHeader(
        {
          name: 'Status',
          cssClass: 'status right-align',
          canFilterBySingleOption: true,
          columnType: TransitionColumnType.STATUS,
        },
        new LogSelectFilter(Array.from({length: 4}, () => '')),
      ),
      options: ['ABORTED', 'MERGED', 'N/A', 'PLAYED'],
    },
  ];
  private trace: Trace<HierarchyTreeNode> | undefined;
  private positionUpdate: TracePositionUpdate | undefined;

  override async setUpTestEnvironment(): Promise<void> {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    const parser = (
      await getPerfettoParser(
        TraceType.TRANSITION,
        'traces/perfetto/shell_transitions_trace.perfetto-trace',
      )
    ).parser;

    this.trace = new TraceBuilder<HierarchyTreeNode>()
      .setType(TraceType.TRANSITION)
      .setParser(parser)
      .build();

    this.positionUpdate = TracePositionUpdate.fromTraceEntry(
      this.trace.getEntry(0),
    );
  }

  override async createPresenterWithEmptyTrace(
    callback: NotifyLogViewCallbackType<UiData>,
  ): Promise<Presenter> {
    const traces = new TracesBuilder()
      .setEntries(TraceType.TRANSITION, [])
      .build();
    const trace = assertDefined(
      traces.getTrace<HierarchyTreeNode>(TraceType.TRANSITION),
    );
    return new Presenter(trace, traces, new InMemoryStorage(), callback);
  }

  override async createPresenter(
    callback: NotifyLogViewCallbackType<UiData>,
    trace = this.trace,
    positionUpdate = assertDefined(this.getPositionUpdate()),
  ): Promise<Presenter> {
    const transitionTrace = assertDefined(trace);
    const traces = new Traces();
    traces.addTrace(transitionTrace);

    const presenter = new Presenter(
      transitionTrace,
      traces,
      new InMemoryStorage(),
      callback,
    );
    await presenter.onAppEvent(positionUpdate); // trigger initialization
    return presenter;
  }

  override getPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.positionUpdate);
  }

  override executePropertiesChecksAfterPositionUpdate(uiData: UiDataLog) {
    expect(uiData.entries.length).toBe(5);

    const selectedTransition = assertDefined(uiData.propertyNodes?.at(0)).node;
    expect(selectedTransition.getChildByName('id')?.formattedValue()).toBe(
      '32',
    );
    expect(selectedTransition.getChildByName('type')?.formattedValue()).toBe(
      'OPEN',
    );
    expect(
      selectedTransition.getChildByName('createTimeNs')?.formattedValue(),
    ).toBe('2023-11-21, 13:30:25.429');

    const sendTimeShouldPropagate = uiData.entries[0].fields[2];
    expect(sendTimeShouldPropagate?.propagateEntryTimestamp).toBeTrue();
    const dispatchTimeShouldNotPropagate = uiData.entries[0].fields[3];
    expect(dispatchTimeShouldNotPropagate?.propagateEntryTimestamp).toBeFalse();

    const sendTimeShouldNotPropagate = uiData.entries[3].fields[2];
    expect(sendTimeShouldNotPropagate?.propagateEntryTimestamp).toBeFalse();
    const dispatchTimeShouldPropagate = uiData.entries[3].fields[3];
    expect(dispatchTimeShouldPropagate?.propagateEntryTimestamp).toBeTrue();
  }

  override executeSpecializedTests() {
    describe('Specialized tests', () => {
      const timestamp100 = makeRealTimestamp(100n);
      let uiData: UiData | undefined;

      it('robust to corrupted transitions trace', async () => {
        const timestamp10 = makeRealTimestamp(10n);
        const trace = new TraceBuilder<HierarchyTreeNode | undefined>()
          .setType(TraceType.TRANSITION)
          .setParser(
            new ParserBuilder<HierarchyTreeNode | undefined>()
              .setEntries([undefined])
              .setTimestamps([timestamp10])
              .build(),
          )
          .build();
        const positionUpdate = TracePositionUpdate.fromTimestamp(timestamp10);
        const presenter = await this.createPresenter(
          (newData) => {
            uiData = newData;
          },
          trace as Trace<HierarchyTreeNode>,
          positionUpdate,
        );
        await sendPositionUpdate(trace as Trace<HierarchyTreeNode>, presenter);
        expect(uiData?.entries).toEqual([]);
      });

      it('emits TabbedViewSwitchRequest onPropagatePropertyClick for transactions', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          transitionType: 'OPEN',
          startTransactionId: 123n,
        });
        const transactionsTrace = makeTransactionTrace(timestamp100);
        const presenter = makePresenterWithTraces(
          transitionTrace,
          transactionsTrace,
        );

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            eventFired = true;
          }
        });

        await sendPositionUpdate(transitionTrace, presenter);
        const startTransactionIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'startTransactionId',
        );
        const node = assertDefined(startTransactionIdRow).node;
        expect(node.canPropagate()).toBeTrue();
        await presenter.onPropagatePropertyClick(node);
        expect(eventFired).toBeTrue();
      });

      it('does not emit TabbedViewSwitchRequest onPropagatePropertyClick for transactions if out of bounds', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          transitionType: 'OPEN',
          startTransactionId: 123n,
        });
        const transactionsTrace = makeTransactionTrace(makeRealTimestamp(200n));
        const presenter = makePresenterWithTraces(
          transitionTrace,
          transactionsTrace,
        );

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            eventFired = true;
          }
        });

        await sendPositionUpdate(transitionTrace, presenter);
        const startTransactionIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'startTransactionId',
        );
        const node = assertDefined(startTransactionIdRow).node;
        expect(node.canPropagate()).toBeFalse();
        await presenter.onPropagatePropertyClick(node);
        expect(eventFired).toBeFalse();
      });

      it('emits TabbedViewSwitchRequest onPropagatePropertyClick for windows participant', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          windows: [159077656n],
        });
        const wmTrace = makeWindowManagerTrace([
          {token: 159077656, title: 'testTitle'},
        ]);
        const presenter = makePresenterWithTraces(transitionTrace, wmTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            if (event.newActiveTrace.type === TraceType.WINDOW_MANAGER) {
              expect(event.metadata?.['wmToken']).toEqual(159077656);
              eventFired = true;
            }
          }
        });

        await sendPositionUpdate(transitionTrace, presenter);
        const entry = assertDefined(uiData).entries[0];
        const participantsField = assertDefined(
          entry.fields.find((f) => f.spec.name === 'Participants'),
        );
        const participants = assertDefined(participantsField.value) as Array<
          string | ClickableProperty
        >;
        const clickableProp = assertDefined(
          participants.find((p) => typeof p !== 'string'),
        );
        expect(clickableProp.propertyValue).toEqual('0x97b5518 - testTitle');
        await clickableProp.onClick();
        expect(eventFired).toBeTrue();
      });

      it('does not make windows participant clickable if not present in WM trace', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          windows: [159077656n],
        });
        const wmTrace = makeWindowManagerTrace([]);
        const presenter = makePresenterWithTraces(transitionTrace, wmTrace);

        await sendPositionUpdate(transitionTrace, presenter);
        const entry = assertDefined(uiData).entries[0];
        const participantsField = assertDefined(
          entry.fields.find((f) => f.spec.name === 'Participants'),
        );
        const participants = assertDefined(participantsField.value) as Array<
          string | ClickableProperty
        >;
        const clickableProp = participants.find((p) => typeof p !== 'string');
        expect(clickableProp).toBeUndefined();

        const text = participants.join('');
        expect(text).toEqual('Windows: 0x97b5518');
      });

      it('makes windows participant clickable if present in WM trace even if title is token', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          windows: [159077656n],
        });
        const wmTrace = makeWindowManagerTrace([
          {token: 159077656, title: '0x97b5518'},
        ]);
        const presenter = makePresenterWithTraces(transitionTrace, wmTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            if (event.newActiveTrace.type === TraceType.WINDOW_MANAGER) {
              expect(event.metadata?.['wmToken']).toEqual(159077656);
              eventFired = true;
            }
          }
        });

        await sendPositionUpdate(transitionTrace, presenter);
        const entry = assertDefined(uiData).entries[0];
        const participantsField = assertDefined(
          entry.fields.find((f) => f.spec.name === 'Participants'),
        );
        const participants = assertDefined(participantsField.value) as Array<
          string | ClickableProperty
        >;
        const clickableProp = assertDefined(
          participants.find((p) => typeof p !== 'string'),
        ) as ClickableProperty;

        expect(clickableProp.propertyValue).toEqual('0x97b5518');
        await clickableProp.onClick();
        expect(eventFired).toBeTrue();
      });

      it('does not make layer participant clickable if it has no corresponding layer in SF trace', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          layers: [2],
        });
        const sfTrace = makeSurfaceFlingerTrace([{id: 1, name: 'otherLayer'}]);
        const presenter = makePresenterWithTraces(transitionTrace, sfTrace);

        await sendPositionUpdate(transitionTrace, presenter);
        const entry = assertDefined(uiData).entries[0];
        const participantsField = assertDefined(
          entry.fields.find((f) => f.spec.name === 'Participants'),
        );
        const participants = assertDefined(participantsField.value) as Array<
          string | ClickableProperty
        >;
        const clickableProp = participants.find((p) => typeof p !== 'string');
        expect(clickableProp).toBeUndefined();
        expect(participants).toEqual(['Layers: ', '2']);
      });

      it('emits TabbedViewSwitchRequest onPropagatePropertyClick for layers participant', async () => {
        const transitionTrace = makeTransitionTrace({
          id: 32,
          transitionId: 32,
          layers: [2],
        });
        const sfTrace = makeSurfaceFlingerTrace([{id: 2, name: 'testLayer'}]);
        const presenter = makePresenterWithTraces(transitionTrace, sfTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            if (event.newActiveTrace.type === TraceType.SURFACE_FLINGER) {
              expect(event.metadata?.['sfLayerId']).toEqual(2);
              eventFired = true;
            }
          }
        });

        await sendPositionUpdate(transitionTrace, presenter);
        const entry = assertDefined(uiData).entries[0];
        const participantsField = assertDefined(
          entry.fields.find((f) => f.spec.name === 'Participants'),
        );
        const participants = assertDefined(participantsField.value) as Array<
          string | ClickableProperty
        >;
        const clickableProp = assertDefined(
          participants.find((p) => typeof p !== 'string'),
        ) as ClickableProperty;
        expect(clickableProp.propertyValue).toEqual('2 - testLayer');
        await clickableProp.onClick();
        expect(eventFired).toBeTrue();
      });

      function makeTransitionTrace(props: object) {
        return new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.TRANSITION)
          .setTimestamps([timestamp100])
          .setEntries([
            new HierarchyTreeBuilder()
              .setId('transition')
              .setName('transition')
              .setProperties(props)
              .setRootNodeFormatter(new SetFormatters())
              .build(),
          ])
          .build();
      }

      function makeTransactionTrace(ts: Timestamp) {
        return new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.TRANSACTIONS)
          .setTimestamps([ts])
          .setEntries([
            new HierarchyTreeBuilder()
              .setId('entry')
              .setName('entry')
              .setChildren([
                {
                  id: 'transaction',
                  name: 'transaction',
                  properties: {
                    transactionId: 123,
                  },
                },
              ])
              .build(),
          ])
          .build();
      }

      function makeWindowManagerTrace(
        tokensAndTitles: Array<{token: number; title: string}>,
      ): Trace<HierarchyTreeNode> {
        const trace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.WINDOW_MANAGER)
          .setTimestamps([timestamp100])
          .setEntries([
            new HierarchyTreeBuilder().setId('entry').setName('entry').build(),
          ])
          .build();
        spyOn(trace, 'customQuery').and.returnValue(
          Promise.resolve(tokensAndTitles),
        );
        return trace;
      }

      function makeSurfaceFlingerTrace(
        layersAndNames: Array<{id: number; name: string}>,
      ): Trace<HierarchyTreeNode> {
        const trace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([timestamp100])
          .setEntries([
            new HierarchyTreeBuilder().setId('entry').setName('entry').build(),
          ])
          .build();
        spyOn(trace, 'customQuery').and.returnValue(
          Promise.resolve(layersAndNames),
        );
        return trace;
      }

      function makePresenterWithTraces(
        transitionTrace: Trace<HierarchyTreeNode>,
        otherTrace: Trace<HierarchyTreeNode>,
      ) {
        const traces = new Traces();
        traces.addTrace(transitionTrace);
        traces.addTrace(otherTrace);
        return new Presenter(
          transitionTrace,
          traces,
          new InMemoryStorage(),
          (newData: UiData) => {
            uiData = newData;
          },
        );
      }

      async function sendPositionUpdate(
        transitionTrace: Trace<HierarchyTreeNode>,
        presenter: Presenter,
      ) {
        const positionUpdate = TracePositionUpdate.fromTraceEntry(
          transitionTrace.getEntry(0),
        );
        await presenter.onAppEvent(positionUpdate);
        await new Timer().wait(
          () => uiData !== undefined && !uiData.isFetchingData,
        );
      }
    });
  }
}

describe('PresenterTransitions', () => {
  new PresenterTransitionsTest().execute();
});

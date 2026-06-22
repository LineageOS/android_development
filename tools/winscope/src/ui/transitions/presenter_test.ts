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
import {Timer} from '@common/time/timer';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {ParserBuilder} from '@trace_api/testing/parser_builder';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {Trace} from '@trace_api/trace';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {NotifyLogViewCallbackType} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {AbstractLogViewerPresenterTest} from '@ui/shared/log/testing/abstract_log_viewer_presenter_test';
import {LogHeader, UiDataLog} from '@ui/shared/log/ui_data_log';

import {Presenter} from './presenter';
import {UiData} from './ui_data';

class PresenterTransitionsTest extends AbstractLogViewerPresenterTest<UiData> {
  override readonly expectedHeaders = [
    {
      header: new LogHeader({
        name: 'Id',
        cssClass: 'transition-id right-align',
      }),
    },
    {
      header: new LogHeader(
          {
            name: 'Type',
            cssClass: 'transition-type',
            canFilterBySingleOption: true,
          },
          new LogSelectFilter(Array.from({length: 3}, () => '')),
          ),
      options: ['NONE', 'OPEN', 'TO_FRONT'],
    },
    {header: new LogHeader({name: 'Send Time', cssClass: 'send-time time'})},
    {
      header: new LogHeader({
        name: 'Dispatch Time',
        cssClass: 'dispatch-time time',
      }),
    },
    {
      header: new LogHeader({
        name: 'Play Duration',
        cssClass: 'duration right-align',
      }),
    },
    {
      header: new LogHeader(
          {name: 'Handler', cssClass: 'handler', canFilterBySingleOption: true},
          new LogSelectFilter(Array.from({length: 3}, () => '')),
          ),
      options:
          [
            'N/A',
            'com.android.wm.shell.recents.RecentsTransitionHandler',
            'com.android.wm.shell.transition.DefaultMixedHandler',
          ],
    },
    {
      header: new LogHeader(
          {name: 'Participants', cssClass: 'participants'},
          new LogSelectFilter(
              Array.from({length: 12}, () => ''),
              true,
              '250',
              '100%',
              ),
          ),
      options:
          [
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
          {name: 'Flags', cssClass: 'flags'},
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
          },
          new LogSelectFilter(Array.from({length: 4}, () => '')),
          ),
      options: ['ABORTED', 'MERGED', 'N/A', 'PLAYED'],
    },
  ];
  private trace: Trace<HierarchyTreeNode>|undefined;
  private positionUpdate: TracePositionUpdate|undefined;

  override async setUpTestEnvironment(): Promise<void> {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    const parser =
        (await getPerfettoParser(
             TraceType.TRANSITION,
             'traces/perfetto/shell_transitions_trace.perfetto-trace',
             ))
            .parser;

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
    const traces =
        new TracesBuilder().setEntries(TraceType.TRANSITION, []).build();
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
    await presenter.onAppEvent(positionUpdate);  // trigger initialization
    return presenter;
  }

  override getPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.positionUpdate);
  }

  override executePropertiesChecksAfterPositionUpdate(uiData: UiDataLog) {
    expect(uiData.entries.length).toBe(5);

    const selectedTransition = assertDefined(uiData.propertyNodes?.at(0)).node;
    expect(selectedTransition.getChildByName('id')?.formattedValue())
        .toBe(
            '32',
        );
    expect(selectedTransition.getChildByName('type')?.formattedValue())
        .toBe(
            'OPEN',
        );
    expect(
        selectedTransition.getChildByName('createTimeNs')?.formattedValue(),
        )
        .toBe('2023-11-21, 13:30:25.429');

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
      it('robust to corrupted transitions trace', async () => {
        const timestamp10 = makeRealTimestamp(10n);
        const trace = new TraceBuilder<HierarchyTreeNode|undefined>()
                          .setType(TraceType.TRANSITION)
                          .setParser(
                              new ParserBuilder<HierarchyTreeNode|undefined>()
                                  .setEntries([undefined])
                                  .setTimestamps([timestamp10])
                                  .build(),
                              )
                          .build();
        const positionUpdate = TracePositionUpdate.fromTimestamp(timestamp10);
        let uiData: UiData|undefined;
        const presenter = await this.createPresenter(
            (newData) => {
              uiData = newData;
            },
            trace as Trace<HierarchyTreeNode>,
            positionUpdate,
        );
        await presenter.onAppEvent(positionUpdate);
        await new Timer().wait(
            () => uiData !== undefined && !uiData.isFetchingData,
        );
        expect(uiData?.entries).toEqual([]);
      });
    });
  }
}

describe('PresenterTransitions', () => {
  new PresenterTransitionsTest().execute();
});

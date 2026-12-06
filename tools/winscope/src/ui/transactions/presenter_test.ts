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
import {parseAndConvertToPerfettoTrace} from '@legacy_file_readers/testing/fixture_utils';
import {FileReaderTransactions} from '@legacy_file_readers/transactions/file_reader_transactions';
import {SetFormatters} from '@parsers/operations/set_formatters';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {TransactionColumnType} from '@trace/transactions/transaction_column_type';
import {DistinctValuesQuery} from '@trace_api/custom_queries/distinct_values_query';
import {CustomQuery} from '@trace_api/custom_query';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {makeEmptyTrace} from '@trace_api/testing/trace_test_helpers';
import {Trace} from '@trace_api/trace';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertySource} from '@tree_node/property_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {NotifyLogViewCallbackType} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {AbstractLogViewerPresenterTest} from '@ui/shared/log/testing/abstract_log_viewer_presenter_test';
import {LogHeader} from '@ui/shared/log/ui_data_log';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

import {Presenter} from './presenter';
import {UiData} from './ui_data';

class PresenterTransactionsTest extends AbstractLogViewerPresenterTest<UiData> {
  override readonly expectedHeaders = [
    {
      header: new LogHeader(
        {
          name: 'TX ID',
          cssClass: 'transaction-id right-align',
          columnType: TransactionColumnType.TRANSACTION_ID,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 1295}, () => '')),
      ),
      options: ['N/A', '2211908157441', '2211908157443', '2211908157445'],
      totalOptions: 1295,
    },
    {
      header: new LogHeader(
        {
          name: 'VSYNC ID',
          cssClass: 'vsyncid right-align',
          columnType: TransactionColumnType.VSYNC_ID,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 712}, () => '')),
      ),
      options: ['1', '2', '3', '4'],
      totalOptions: 712,
    },
    {
      header: new LogHeader(
        {
          name: 'PID',
          cssClass: 'pid right-align',
          columnType: TransactionColumnType.PID,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 8}, () => '')),
      ),
      options: ['N/A', '0', '515', '1593', '2022', '2322', '2463', '3300'],
    },
    {
      header: new LogHeader(
        {
          name: 'UID',
          cssClass: 'uid right-align',
          columnType: TransactionColumnType.UID,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 6}, () => '')),
      ),
      options: ['N/A', '1000', '1003', '10169', '10235', '10239'],
    },
    {
      header: new LogHeader(
        {
          name: 'PROCESS',
          cssClass: 'process',
          columnType: TransactionColumnType.PROCESS,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(['']),
      ),
      options: ['N/A'],
    },
    {
      header: new LogHeader(
        {
          name: 'TYPE',
          cssClass: 'transaction-type',
          columnType: TransactionColumnType.TRANSACTION_TYPE,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 6}, () => '')),
      ),
      options: [
        'DISPLAY_CHANGED',
        'LAYER_ADDED',
        'LAYER_CHANGED',
        'LAYER_DESTROYED',
        'LAYER_HANDLE_DESTROYED',
        'NOOP',
      ],
    },
    {
      header: new LogHeader(
        {
          name: 'LAYER/DISP ID',
          cssClass: 'layer-or-display-id right-align',
          columnType: TransactionColumnType.LAYER_OR_DISPLAY_ID,
          canFilterBySingleOption: true,
        },
        new LogSelectFilter(Array.from({length: 116}, () => '')),
      ),
      options: [
        'N/A',
        ...Array.from({length: 114}, (_, i) => `${i + 1}`),
        '4294967295',
      ],
    },
    {
      header: new LogHeader(
        {
          name: 'CHANGES',
          cssClass: 'flags',
          columnType: TransactionColumnType.FLAGS,
        },
        new LogSelectFilter(
          Array.from({length: 29}, () => ''),
          true,
          '250',
          '100%',
        ),
      ),
      options: [
        'eAcquireFenceChanged',
        'eAlphaChanged',
        'eAutoRefreshChanged',
        'eBackgroundBlurRadiusChanged',
        'eBufferChanged',
        'eBufferCropChanged',
        'eBufferTransformChanged',
        'eColorChanged',
        'eColorSpaceAgnosticChanged',
        'eCornerRadiusChanged',
        'eCropChanged',
        'eDataspaceChanged',
        'eDestinationFrameChanged',
        'eDisplayProjectionChanged',
        'eFlagsChanged',
        'eFrameRateSelectionPriority',
        'eHasListenerCallbacksChanged',
        'eHdrMetadataChanged',
        'eInputInfoChanged',
        'eLayerChanged',
        'eLayerStackChanged',
        'eMatrixChanged',
        'eMetadataChanged',
        'ePositionChanged',
        'eProducerDisconnect',
        'eRelativeLayerChanged',
        'eReparent',
        'eSurfaceDamageRegionChanged',
        'eTransformToDisplayInverseChanged',
      ],
    },
  ];
  private trace: Trace<HierarchyTreeNode> | undefined;
  private positionUpdate: TracePositionUpdate | undefined;

  override executeSpecializedTests() {
    describe('Specialized tests', () => {
      const timestamp100 = makeRealTimestamp(100n);
      let presenter: Presenter;
      let uiData: UiData;

      beforeAll(async () => {
        await this.setUpTestEnvironment();
      });

      beforeEach(async () => {
        presenter = await this.createPresenter((newData: UiData) => {
          uiData = newData;
        });
        await new Timer().wait(
          () => uiData !== undefined && !uiData.isFetchingData,
        );
      });

      it('keeps properties related to what has changed regardless of hide defaults', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        await new Timer().wait(() => !uiData.isFetchingData);
        await presenter.onLogEntryClick(10);
        expect(assertDefined(uiData.propertyNodes).length).toBe(16);
        let properties = assertDefined(uiData.propertyNodes).map(
          (n) => n.node.name,
        );
        expect(properties).toContain('transformToDisplayInverse');
        expect(properties).toContain('destinationFrame');
        expect(properties).toContain('autoRefresh');

        await presenter.onLogEntryClick(279);
        properties = assertDefined(uiData.propertyNodes).map(
          (n) => n.node.name,
        );
        expect(properties).toContain('flags');
        expect(properties).toContain('parentId');
        expect(properties).toContain('relativeParentId');
        expect(properties).not.toContain('transformToDisplayInverse');
        expect(properties).not.toContain('destinationFrame');
        expect(properties).not.toContain('autoRefresh');

        await presenter.onLogEntryClick(584);
        properties = assertDefined(uiData.propertyNodes).map(
          (n) => n.node.name,
        );
        expect(properties).toContain('flags');
        expect(properties).toContain('layerId');
        expect(properties).toContain('x');
        expect(properties).toContain('y');
        expect(properties).toContain('z');
        expect(properties).not.toContain('parentId');
        expect(properties).not.toContain('relativeParentId');
      });

      it('formats layerId with name in properties tree', async () => {
        const txTrace = makeTransactionsTrace(3, timestamp100);
        const sfTrace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([timestamp100])
          .setEntries([jasmine.createSpyObj('HierarchyTreeNode', ['isRoot'])])
          .build();
        spyOn(sfTrace, 'customQuery').and.returnValue(Promise.resolve([
            {id: 3, name: 'MockLayer'}
        ]));
        const presenter = makePresenterWithTraces(txTrace, sfTrace);

        await sendPositionUpdate(txTrace, presenter);
        await presenter.onLogEntryClick(0);
        const properties = uiData?.propertyNodes?.map((n) => n.node.name) ?? [];
        const layerIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'layerId',
        );
        const node = assertDefined(layerIdRow).node;
        expect(node.formattedValue()).toEqual('3 - MockLayer');
      });

      it('emits TabbedViewSwitchRequest onPropagatePropertyClick', async () => {
        const txTrace = makeTransactionsTrace(3, timestamp100);
        const sfTrace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([timestamp100])
          .setEntries([jasmine.createSpyObj('HierarchyTreeNode', ['isRoot'])])
          .build();
        spyOn(sfTrace, 'customQuery').and.returnValue(Promise.resolve([]));
        const presenter = makePresenterWithTraces(txTrace, sfTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            eventFired = true;
          }
        });

        await sendPositionUpdate(txTrace, presenter);
        await presenter.onLogEntryClick(0);
        const layerIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'layerId',
        );
        const node = assertDefined(layerIdRow).node;
        await presenter.onPropagatePropertyClick(node);
        expect(eventFired).toBeTrue();
      });

      it('does not emit TabbedViewSwitchRequest onPropagatePropertyClick if no corresponding SF entry', async () => {
        const txTrace = makeTransactionsTrace(3, timestamp100);
        const sfTimestamp1 = timestamp100.add(1000000000n);
        const sfTimestamp2 = timestamp100.add(2000000000n);
        const sfTrace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([sfTimestamp1, sfTimestamp2])
          .setEntries([
            jasmine.createSpyObj('HierarchyTreeNode', ['isRoot']),
            jasmine.createSpyObj('HierarchyTreeNode', ['isRoot']),
          ])
          .build();
        spyOn(sfTrace, 'customQuery').and.returnValue(Promise.resolve([]));
        const presenter = makePresenterWithTraces(txTrace, sfTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            eventFired = true;
          }
        });

        await sendPositionUpdate(txTrace, presenter);
        await presenter.onLogEntryClick(0);
        const layerIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'layerId',
        );
        const node = assertDefined(layerIdRow).node;
        await presenter.onPropagatePropertyClick(node);
        expect(eventFired).toBeFalse();
      });

      it('does not emit TabbedViewSwitchRequest onPropagatePropertyClick if layerId is invalid', async () => {
        const txTrace = makeTransactionsTrace(0, timestamp100);
        const sfTrace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([timestamp100])
          .setEntries([jasmine.createSpyObj('HierarchyTreeNode', ['isRoot'])])
          .build();
        spyOn(sfTrace, 'customQuery').and.returnValue(Promise.resolve([]));
        const presenter = makePresenterWithTraces(txTrace, sfTrace);

        let eventFired = false;
        presenter.setEmitEvent(async (event) => {
          if (event instanceof TabbedViewSwitchRequest) {
            eventFired = true;
          }
        });

        await sendPositionUpdate(txTrace, presenter);
        await presenter.onLogEntryClick(0);
        const layerIdRow = uiData?.propertyNodes?.find(
          (row) => row.node.name === 'layerId',
        );
        const node = assertDefined(layerIdRow).node;
        await presenter.onPropagatePropertyClick(node);
        expect(eventFired).toBeFalse();
      });

      it('populates tooltip with layer name even if not clickable', async () => {
        const txTrace = makeTransactionsTrace(1, timestamp100);
        const sfTrace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setTimestamps([timestamp100])
          .setEntries([jasmine.createSpyObj('HierarchyTreeNode', ['isRoot'])])
          .build();
        spyOn(sfTrace, 'customQuery').and.returnValue(Promise.resolve([
            {id: 1, name: 'MockLayer1'},
        ]));
        const presenter = makePresenterWithTraces(txTrace, sfTrace);

        await sendPositionUpdate(txTrace, presenter);
        const entryWithLayer1 = assertDefined(uiData).entries[0];
        const field = assertDefined(entryWithLayer1).fields.find(
          (f) =>
            f.spec.columnType === TransactionColumnType.LAYER_OR_DISPLAY_ID,
        );
        expect(field?.tooltip).toBe('MockLayer1');
      });

      function makeTransactionsTrace(layerId: number, timestamp: Timestamp) {
        const trace = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.TRANSACTIONS)
          .setTimestamps([timestamp])
          .setEntries([
            new HierarchyTreeBuilder()
              .setId('entry')
              .setName('entry')
              .setProperties({vsyncId: 1})
              .setRootNodeFormatter(new SetFormatters())
              .setChildren([
                {
                  id: 'transaction',
                  name: 'transaction',
                  properties: {
                    layerId,
                    transactionType: 'LAYER_CHANGED',
                    what: 'eLayerChanged',
                  },
                },
              ])
              .build(),
          ])
          .build();
        spyOn(trace, 'customQuery').and.callFake(
          async <Q>(query: CustomQuery<Q>) => [] as unknown as Q,
        );
        return trace;
      }

      function makePresenterWithTraces(
        txTrace: Trace<HierarchyTreeNode>,
        otherTrace: Trace<HierarchyTreeNode>,
      ) {
        const traces = new Traces();
        traces.addTrace(txTrace);
        traces.addTrace(otherTrace);
        return new Presenter(
          txTrace,
          traces,
          new InMemoryStorage(),
          (newData) => {
            uiData = newData;
          },
        );
      }

      async function sendPositionUpdate(
        txTrace: Trace<HierarchyTreeNode>,
        presenter: Presenter,
      ) {
        const positionUpdate = TracePositionUpdate.fromTraceEntry(
          txTrace.getEntry(0),
        );
        await presenter.onAppEvent(positionUpdate);
        await new Timer().wait(
          () => uiData !== undefined && !uiData.isFetchingData,
        );
      }
    });
  }

  override async setUpTestEnvironment(): Promise<void> {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    const parser = await parseAndConvertToPerfettoTrace(
      'traces/elapsed_and_real_timestamp/Transactions.pb',
      [FileReaderTransactions.createInstance],
    );
    this.trace = new TraceBuilder<HierarchyTreeNode>()
      .setType(TraceType.TRANSACTIONS)
      .setParser(parser)
      .build();
    this.positionUpdate = TracePositionUpdate.fromTraceEntry(
      this.trace.getEntry(0),
    );
  }

  override async createPresenterWithEmptyTrace(
    callback: NotifyLogViewCallbackType<UiData>,
  ): Promise<Presenter> {
    const trace = makeEmptyTrace<HierarchyTreeNode>(TraceType.TRANSACTIONS);
    spyOn(trace, 'customQuery').and.callFake(
      async <Q>(query: CustomQuery<Q>) => [] as unknown as Q,
    );
    const traces = new Traces();
    traces.addTrace(trace);
    return new Presenter(trace, traces, new InMemoryStorage(), callback);
  }

  override async createPresenter(
    callback: NotifyLogViewCallbackType<UiData>,
  ): Promise<Presenter> {
    const traces = new Traces();
    traces.addTrace(assertDefined(this.trace));
    const presenter = new Presenter(
      assertDefined(this.trace),
      traces,
      new InMemoryStorage(),
      callback,
    );
    await presenter.onAppEvent(this.getPositionUpdate()); // trigger initialization
    return presenter;
  }

  override getPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.positionUpdate);
  }
}

describe('PresenterTransactions', () => {
  new PresenterTransactionsTest().execute();
});

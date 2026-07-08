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

import {VirtualScrollViewportComponent} from '@app/shared/scroll/virtual_scroll_viewport_component';
import {AbstractLogViewerComponentTester} from '@app/shared/testing/abstract_log_viewer_component_tester';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeElapsedTimestamp} from '@common/time/testing/test_helpers';
import {TransactionColumnType} from '@trace/transactions/transaction_column_type';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {LogEntry, LogField, LogHeader} from '@ui/shared/log/ui_data_log';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {flattenNodesToRows} from '@ui/shared/tree/ui_tree_node_helpers';
import {UiData} from '@ui/transactions/ui_data';

import {ViewerTransactionsComponent} from './viewer_transactions_component';

class ViewerTransactionsComponentTest extends
    AbstractLogViewerComponentTester<ViewerTransactionsComponent, UiData> {
  protected override readonly testProperties = true;
  protected override readonly hasTimeControls = true;
  protected override readonly testScroll = true;
  protected override readonly initialEntries = 8;
  protected override readonly propertiesSectionTitle =
      'PROPERTIES - PROTO DUMP';
  protected override readonly propertiesPlaceholder =
      'No current or selected transaction with additional properties.';

  protected override checkTimestampInTable(
      dom: DOMTestHelper<ViewerTransactionsComponent>,
      ): void {
    const entryTimestamp = dom.get('.scroll .entry .time');
    entryTimestamp.checkTextExact('1ns');
  }

  protected async setUpTestEnvironment(): Promise<[
    DOMTestHelper<ViewerTransactionsComponent>,
    VirtualScrollViewportComponent,
    ViewerTransactionsComponent,
  ]> {
    const hierarchyTree = new HierarchyTreeBuilder()
                              .setId('Transactions')
                              .setName('tree')
                              .build();

    const propertiesTree = new PropertyTreeBuilder()
                               .setRootId('Transactions')
                               .setName('tree')
                               .setValue(undefined)
                               .build();

    const ts = makeElapsedTimestamp(BigInt(1));

    const trace = new TraceBuilder<HierarchyTreeNode>()
                      .setEntries([hierarchyTree, hierarchyTree])
                      .setTimestamps([ts, ts])
                      .build();

    const entry1 = new LogEntry(
        trace.getEntry(0),
        Array.from({length: 7}, () => this.testField).concat([
          new LogField(
              {
                name: 'Test Column',
                cssClass: 'test-class-flags',
                columnType: TransactionColumnType.FLAGS,
              },
              'VALUE',
              ),
        ]),
        async () => propertiesTree,
    );

    const uiData = new UiData(
        [new LogHeader(this.testSpec, new LogSelectFilter([]))],
        [entry1],
        1,
        0,
        0,
        flattenNodesToRows(
            [UiPropertyTreeNode.from(propertiesTree)],
            false,
            false,
            '',
            ),
        {},
    );
    return this.initializeTestEnvironment(uiData, ViewerTransactionsComponent);
  }

  protected override async setUpTestEnvironmentForScroll(): Promise<[
    DOMTestHelper<ViewerTransactionsComponent>,
    VirtualScrollViewportComponent,
    ViewerTransactionsComponent,
  ]> {
    const hierarchyTree = new HierarchyTreeBuilder()
                              .setId('Transactions')
                              .setName('tree')
                              .build();

    const propertiesTree = new PropertyTreeBuilder()
                               .setRootId('Transactions')
                               .setName('tree')
                               .setValue(undefined)
                               .build();

    const ts = makeElapsedTimestamp(BigInt(1));

    const trace = new TraceBuilder<HierarchyTreeNode>()
                      .setType(TraceType.TRANSACTIONS)
                      .setEntries([hierarchyTree, hierarchyTree])
                      .setTimestamps([ts, ts])
                      .build();

    const uiData = new UiData(
        [],
        [],
        0,
        0,
        0,
        flattenNodesToRows(
            [UiPropertyTreeNode.from(propertiesTree)],
            false,
            false,
            '',
            ),
        {},
    );

    const shortMessage = 'flag1 | flag2';
    const longMessage = shortMessage.repeat(20);
    const traceEntry = trace.getEntry(0);

    for (let i = 0; i < 200; i++) {
      const entry = new LogEntry(
          traceEntry,
          Array.from({length: 8}, () => this.testField).concat([
            new LogField(
                {
                  name: 'Test Column Flags',
                  cssClass: 'test-class-flags',
                  columnType: TransactionColumnType.FLAGS,
                },
                i % 2 === 0 ? shortMessage : longMessage,
                ),
          ]),
          async () => propertiesTree,
      );
      uiData.entries.push(entry);
    }

    return await this.initializeTestEnvironment(
        uiData,
        ViewerTransactionsComponent,
    );
  }
}

describe('ViewerTransactionsComponent', () => {
  let originalTimeout: number;

  beforeAll(() => {
    originalTimeout = jasmine.DEFAULT_TIMEOUT_INTERVAL;
    jasmine.DEFAULT_TIMEOUT_INTERVAL = 30000;
    setupTestEnvironment();
  });

  afterAll(() => {
    jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
  });

  new ViewerTransactionsComponentTest().execute();
});

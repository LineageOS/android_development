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
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {assertDefined} from '@common/assert';
import {FilterFlag} from '@common/filter_flag';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {createPersistentStoreProxy} from '@common/store/persistent_store_proxy';
import {Store} from '@common/store/store';
import {Trace} from '@trace_api/trace';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter, LogTextFilter} from '@ui/shared/log/log_filters';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {
  LogEntry,
  LogField,
  LogHeader,
  UiDataLog,
} from '@ui/shared/log/ui_data_log';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {FlattenedTreeRow} from '@ui/shared/tree/flattened_tree_row';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';

export class MockPresenter extends AbstractLogViewerPresenter<
  UiDataLog,
  HierarchyTreeNode
> {
  protected override logPresenter = new LogPresenter<LogEntry>();
  protected override propertiesPresenter = new PropertiesPresenter(
    createPersistentStoreProxy(
      'showDefaults',
      {
        showDefaults: {
          name: 'Show defaults',
          enabled: false,
          tooltip: `If checked, shows the value of all properties.
Otherwise, hides all properties whose value is
the default for its data type.`,
        },
      } as UserOptions,
      new InMemoryStorage(),
    ),
    new TextFilter(),
    [],
  );
  stringTextFilterColumn = {
    name: 'String Column',
    cssClass: 'string-column',
  };
  numberColumn = {
    name: 'Number Column',
    cssClass: 'number-column',
  };
  timestampColumn = {
    name: 'Timestamp Column',
    cssClass: 'timestamp-column',
  };
  stringSelectColumn = {
    name: 'Text Column',
    cssClass: 'text-column',
  };

  constructor(
    trace: Trace<HierarchyTreeNode>,
    store: Store,
    notifyViewCallback: NotifyLogViewCallbackType<UiDataLog>,
    traces?: Traces,
  ) {
    super(trace, store, notifyViewCallback, MockData.createEmpty(), traces);
  }

  setCrossTraceResolver(resolver: CrossTraceLinkResolver) {
    this.crossTraceResolver = resolver;
  }

  protected override async makeUiDataEntries(): Promise<LogEntry[]> {
    if (this.trace.lengthEntries === 0) return [];
    const entries: LogEntry[] = [
      new LogEntry(
        this.trace.getEntry(0),
        [
          new LogField(this.stringTextFilterColumn, 'stringValue'),
          new LogField(this.numberColumn, 0),
          new LogField(
            this.timestampColumn,
            this.trace.getEntry(0).getTimestamp(),
          ),
          new LogField(this.stringSelectColumn, 'stringValue'),
        ],
        async () =>
          (await this.trace.getEntry(0).getValue()).getAllProperties(),
      ),
      new LogEntry(
        this.trace.getEntry(1),
        [
          new LogField(this.stringTextFilterColumn, 'differentValue'),
          new LogField(this.numberColumn, 1),
          new LogField(
            this.timestampColumn,
            this.trace.getEntry(1).getTimestamp(),
          ),
          new LogField(this.stringSelectColumn, 'differentValue'),
        ],
        async () =>
          (await this.trace.getEntry(1).getValue()).getAllProperties(),
      ),
      new LogEntry(
        this.trace.getEntry(2),
        [
          new LogField(this.stringTextFilterColumn, 'stringValue'),
          new LogField(this.numberColumn, 2),
          new LogField(
            this.timestampColumn,
            this.trace.getEntry(2).getTimestamp(),
          ),
          new LogField(this.stringSelectColumn, 'stringValue'),
        ],
        async () =>
          (await this.trace.getEntry(2).getValue()).getAllProperties(),
      ),
      new LogEntry(
        this.trace.getEntry(3),
        [
          new LogField(this.stringTextFilterColumn, 'differentValue'),
          new LogField(this.numberColumn, 3),
          new LogField(
            this.timestampColumn,
            this.trace.getEntry(3).getTimestamp(),
          ),
          new LogField(this.stringSelectColumn, 'differentValue'),
        ],
        async () =>
          (await this.trace.getEntry(3).getValue()).getAllProperties(),
      ),
    ];
    return entries;
  }

  protected override makeHeaders(): LogHeader[] {
    const stringFilter = new LogTextFilter(
      new TextFilter(undefined, [FilterFlag.KEEP_ONLY_MATCHES]),
    );
    const numberFilter = new LogSelectFilter(['0', '1', '2', '3']);
    const headers = [
      new LogHeader(this.stringTextFilterColumn, stringFilter),
      new LogHeader(this.numberColumn, numberFilter),
      new LogHeader(this.stringSelectColumn, new LogSelectFilter([])),
      new LogHeader(this.timestampColumn),
    ];
    return headers;
  }

  protected override async updateFiltersInHeaders(headers: LogHeader[]) {
    for (const header of headers) {
      if (header.spec === this.stringSelectColumn) {
        (assertDefined(header.filter) as LogSelectFilter).options = [
          'stringValue',
          'differentValue',
        ];
      }
    }
  }
}

export class MockData implements UiDataLog {
  isFetchingData = false;
  checkScrollViewportCount = 0;

  constructor(
    public headers: LogHeader[],
    public entries: LogEntry[],
    public currentIndex: undefined | number,
    public selectedIndex: undefined | number,
    public scrollToIndex: undefined | number,
    public propertyNodes:
      | Array<FlattenedTreeRow<UiPropertyTreeNode>>
      | undefined,
    public propertiesUserOptions: UserOptions,
    public isDarkMode = false,
  ) {}

  static createEmpty(): MockData {
    return new MockData([], [], undefined, undefined, undefined, undefined, {});
  }
}

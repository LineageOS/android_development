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

import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {ColumnSpec, LogField} from '@ui/shared/log/ui_data_log';

import {LocationField, ProtologEntry, UiData} from './ui_data';

describe('UiData Protolog', () => {
  const testSpec: ColumnSpec = {name: 'test-spec', cssClass: 'test-class'};

  it('createEmpty creates correct UiData', () => {
    const uiData = UiData.createEmpty();
    expect(uiData.headers).toEqual([]);
    expect(uiData.entries).toEqual([]);
    expect(uiData.currentIndex).toBeUndefined();
    expect(uiData.selectedIndex).toBeUndefined();
    expect(uiData.scrollToIndex).toBeUndefined();
    expect(uiData.searchMatches).toEqual([]);
    expect(uiData.isFetchingData).toBe(false);
    expect(uiData.checkScrollViewportCount).toBe(0);
  });

  it('ProtologEntry formats for clipboard correctly', () => {
    const tree = new HierarchyTreeBuilder().setId('').setName('').build();
    const trace = new TraceBuilder<HierarchyTreeNode>()
                      .setType(TraceType.PROTO_LOG)
                      .setEntries([tree])
                      .setTimestamps([makeRealTimestamp(10000000000n)])
                      .build();
    const traceEntry = trace.getEntry(0);

    const clickableProperties = [
      'prop1',
      {propertyValue: 'prop2', tooltip: 't2', onClick: () => {}},
    ];
    const clickablePropertyField = new LogField(testSpec, clickableProperties);
    const stringField = new LogField(testSpec, 'normal value\nwith newline');
    const tsField = new LogField(testSpec, traceEntry.getTimestamp());

    const entry = new ProtologEntry(traceEntry, [
      clickablePropertyField,
      stringField,
      tsField,
    ]);

    const res = entry.formatForClipboard(false);
    const expected =
        '1970-01-01, 00:00:10.000\tprop1, prop2\tnormal value\twith newline\t1970-01-01, 00:00:10.000';
    expect(res).toEqual(expected);

    const resTimeOnly = entry.formatForClipboard(true);
    const expectedTimeOnly =
        '00:00:10.000\tprop1, prop2\tnormal value\twith newline\t00:00:10.000';
    expect(resTimeOnly).toEqual(expectedTimeOnly);
  });

  it('LocationField returns correct filter matches', () => {
    const locWithColon = new LocationField(testSpec, 'File.java:123');
    expect(locWithColon.getFilterValueMatch()).toEqual('File.java');

    const locWithoutColon = new LocationField(testSpec, 'File.java');
    expect(locWithoutColon.getFilterValueMatch()).toEqual('File.java');
  });
});

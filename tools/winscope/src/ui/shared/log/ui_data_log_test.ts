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
import {ColumnType} from '@trace_api/column_type';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {ColumnSpec, LogEntry, LogField} from '@ui/shared/log/ui_data_log';

describe('UiDataLog', () => {
  const testSpec: ColumnSpec = {name: 'test-spec', cssClass: 'test-class'};

  it('LogEntry formats for clipboard correctly', () => {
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
    const mockColumnType = {name: 'test', customQuery: () => undefined};

    const ignoreField = new LogField(
      {
        name: 'Test Column',
        cssClass: 'test-class',
        columnType: mockColumnType,
      },
      'ignore me',
    );

    const entry = new LogEntry(
      traceEntry,
      [clickablePropertyField, stringField, tsField, ignoreField],
      undefined,
      [mockColumnType],
    );

    const res = entry.formatForClipboard(false);
    const expected =
      '1970-01-01, 00:00:10.000\tprop1prop2\tnormal value\twith newline\t1970-01-01, 00:00:10.000';
    expect(res).toEqual(expected);

    const resTimeOnly = entry.formatForClipboard(true);
    const expectedTimeOnly =
      '00:00:10.000\tprop1prop2\tnormal value\twith newline\t00:00:10.000';
    expect(resTimeOnly).toEqual(expectedTimeOnly);
  });

  describe('LogField', () => {
    it('formats array values correctly', () => {
      const clickableProperties = [
        'prop1',
        {propertyValue: 'prop2', tooltip: 't2', onClick: () => {}},
      ];
      const field = new LogField(testSpec, clickableProperties);
      expect(field.format()).toEqual('prop1prop2');
    });

    it('formats timestamps correctly', () => {
      const ts = makeRealTimestamp(10000000000n);
      const field = new LogField(testSpec, ts);
      expect(field.format(false)).toEqual('1970-01-01, 00:00:10.000');
      expect(field.format(true)).toEqual('00:00:10.000');
    });

    it('formats normal values correctly', () => {
      const field = new LogField(testSpec, 'normal value');
      expect(field.format()).toEqual('normal value');
    });
  });
});

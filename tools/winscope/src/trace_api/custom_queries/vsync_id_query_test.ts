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

import {UserNotifier} from '@services/user_notifier';
import {
  makeWarningMissingVsyncId,
  queryVsyncId,
  VsyncIdQuery,
} from '@trace_api/custom_queries/vsync_id_query';
import {Trace, TraceEntry} from '@trace_api/trace';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('VsyncIdQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;
  let mockTrace: jasmine.SpyObj<Trace<unknown>>;
  let mockFramesRange: {start: number; end: number};

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
    mockTrace = jasmine.createSpyObj<Trace<unknown>>('MockTrace', [
      'getTableName',
      'getEntryIndexToRowIdMap',
      'getEntry',
    ]);
    mockFramesRange = {start: 0, end: 0};

    jasmine.getEnv().allowRespy(true);
    spyOn(UserNotifier, 'add');
  });

  it('should map vsync ids properly using default query logic', async () => {
    // Trace has 2 entries mapping to row 10 and 11
    (Object.getOwnPropertyDescriptor(mockTrace, 'lengthEntries') || {}).value =
      2;
    Object.defineProperty(mockTrace, 'lengthEntries', {
      value: 2,
      writable: true,
      configurable: true,
    });

    mockTrace.getTableName.and.returnValue('my_table');
    mockTrace.getEntryIndexToRowIdMap.and.returnValue([10, 11]);

    const mockEntry0 = jasmine.createSpyObj<TraceEntry<unknown>>('Entry0', [
      'getIndex',
      'getFramesRange',
      'getTimestamp',
    ]);
    mockEntry0.getIndex.and.returnValue(0);
    mockEntry0.getFramesRange.and.returnValue(mockFramesRange);
    const mockEntry1 = jasmine.createSpyObj<TraceEntry<unknown>>('Entry1', [
      'getIndex',
      'getFramesRange',
      'getTimestamp',
    ]);
    mockEntry1.getIndex.and.returnValue(1);
    mockEntry1.getFramesRange.and.returnValue(mockFramesRange);

    mockTrace.getEntry.and.callFake((index: number) => {
      if (index === 0) return mockEntry0;
      return mockEntry1;
    });

    const mockRows = [
      {'id': 10n, 'key': 'vsync_id', 'value_type': 'int', 'int_value': 123n},
      {'id': 11n, 'key': 'vsync_id', 'value_type': 'uint', 'int_value': 456n},
    ];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);
    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new VsyncIdQuery();
    const result = await query.execute(mockTraceProcessor, mockTrace);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(result.length).toBe(2);
    expect(result[0].getValue()).toBe(123n);
    expect(result[1].getValue()).toBe(456n);
    expect(UserNotifier.add).not.toHaveBeenCalled();
  });

  describe('queryVsyncId', () => {
    it('handles missing vsync ids in rows and triggers warning', async () => {
      // 3 entries: rowId 2, 3, 4
      const entryRange = {start: 0, end: 3};
      const rowIdMap = [2, 3, 4];

      const mockRows = [
        // Missing row 2
        {'id': 3n, 'key': 'vsync_id', 'value_type': 'int', 'int_value': 888n},
        // Missing row 4
      ];

      const rowIterator = makeSpyRowIterator();
      setupMockIteratorWithRows(rowIterator, mockRows);
      const mockQueryResult = makeSpyQueryResult(rowIterator);
      mockTraceProcessor.query.and.resolveTo(mockQueryResult);

      const vsyncIds = await queryVsyncId(
        mockTraceProcessor,
        'table1',
        rowIdMap,
        entryRange,
      );

      expect(vsyncIds).toEqual([-1n, 888n, -1n]);
      expect(UserNotifier.add).toHaveBeenCalledWith(
        makeWarningMissingVsyncId('table1'),
      );
    });
  });
});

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
import {Parser} from '@trace_api/parser';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('VsyncIdQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;
  let mockParser: jasmine.SpyObj<Parser<unknown>>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
    mockParser = jasmine.createSpyObj<Parser<unknown>>('MockParser', [
      'getTableName',
      'getEntryIndexToRowIdMap',
      'getLengthEntries',
      'getTimestamps',
    ]);

    jasmine.getEnv().allowRespy(true);
    spyOn(UserNotifier, 'add');
  });

  it('should map vsync ids properly using default query logic', async () => {
    mockParser.getLengthEntries.and.returnValue(2);
    mockParser.getTableName.and.returnValue('my_table');
    mockParser.getEntryIndexToRowIdMap.and.returnValue([10, 11]);
    mockParser.getTimestamps.and.returnValue([{} as any, {} as any]);

    const mockRows = [
      {'id': 10n, 'key': 'vsync_id', 'value_type': 'int', 'int_value': 123n},
      {'id': 11n, 'key': 'vsync_id', 'value_type': 'uint', 'int_value': 456n},
    ];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);
    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new VsyncIdQuery();
    const result = await query.execute(mockTraceProcessor, mockParser);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(result.length).toBe(2);
    expect(result[0]).toBe(123n);
    expect(result[1]).toBe(456n);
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

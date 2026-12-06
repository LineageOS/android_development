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

import {DistinctValuesQuery} from '@trace_api/custom_queries/distinct_values_query';
import {Row} from '@trace_processor/query_result';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('DistinctValuesQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
  });

  it('should format sql with UNION for multiple columns and execute', async () => {
    const mockRows = [
      {'unique_value': 'val1'},
      {'unique_value': 'val2'},
      {'unique_value': null},
    ];

    const mockQueryResult = createMockQueryResult(mockRows);
    mockQueryResult.numRows.and.returnValue(3);
    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new DistinctValuesQuery(
      'my_table',
      ['colA', 'colB'],
      'FallbackNull',
    );
    const result = await query.execute(mockTraceProcessor);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/SELECT DISTINCT colA AS unique_value/),
    );
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/UNION/),
    );
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/SELECT DISTINCT colB AS unique_value/),
    );
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/ORDER BY unique_value/),
    );

    expect(result).toEqual(['val1', 'val2', 'FallbackNull']);
  });

  it('should return empty array if no rows', async () => {
    const mockQueryResult = createMockQueryResult([]);
    mockQueryResult.numRows.and.returnValue(0);
    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new DistinctValuesQuery('my_table', ['colA']);
    const result = await query.execute(mockTraceProcessor);

    expect(result).toEqual([]);
  });

  function createMockQueryResult(rows: Row[]) {
    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, rows);
    return makeSpyQueryResult(rowIterator);
  }
});

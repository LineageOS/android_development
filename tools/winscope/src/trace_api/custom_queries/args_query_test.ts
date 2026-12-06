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

import {ArgsQuery} from '@trace_api/custom_queries/args_query';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('ArgsQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
  });

  it('should query the trace processor and return the query result', async () => {
    const mockRows = [
      {
        'key': 'key1',
        'value_type': 'int',
        'int_value': 123n,
        'string_value': null,
        'real_value': null,
      },
      {
        'key': 'key2',
        'value_type': 'string',
        'int_value': null,
        'string_value': 'val2',
        'real_value': null,
      },
    ];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);

    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new ArgsQuery(42);
    const result = await query.execute(mockTraceProcessor);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/FROM args WHERE args\.arg_set_id = 42;/),
    );

    expect(result).toBe(mockQueryResult);
  });
});

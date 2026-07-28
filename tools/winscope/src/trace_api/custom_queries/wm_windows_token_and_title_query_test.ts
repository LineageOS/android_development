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

import {WmWindowsTokenAndTitleQuery} from '@trace_api/custom_queries/wm_windows_token_and_title_query';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('WmWindowsTokenAndTitleQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
  });

  it('should execute query and parse tokens and titles', async () => {
    const mockRows = [
      {token: 111n, title: 'Window1'},
      {token: null, title: 'Window2'}, // Should be skipped
      {token: 222n, title: 'Window3'},
    ];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);

    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new WmWindowsTokenAndTitleQuery();
    const result = await query.execute(mockTraceProcessor);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/SELECT DISTINCT token, title/),
    );
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/android_windowmanager_windowcontainer/),
    );

    expect(result).toEqual([
      {token: 111, title: 'Window1'},
      {token: 222, title: 'Window3'},
    ]);
  });
});

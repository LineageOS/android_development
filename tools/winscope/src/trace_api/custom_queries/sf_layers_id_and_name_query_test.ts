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

import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('SfLayersIdAndNameQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
  });

  it('should execute query and map results to array of objects', async () => {
    const mockRows = [
      {'layer_id': 12n, 'layer_name': 'Layer1'},
      {'layer_id': 34n, 'layer_name': 'Layer2'},
    ];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);

    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new SfLayersIdAndNameQuery();
    const result = await query.execute(mockTraceProcessor);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(
        /SELECT DISTINCT layer_id, layer_name FROM surfaceflinger_layer/,
      ),
    );

    expect(result).toEqual([
      {id: 12, name: 'Layer1'},
      {id: 34, name: 'Layer2'},
    ]);
  });
});

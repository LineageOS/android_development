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

import {ViewCaptureMetadataQuery} from '@trace_api/custom_queries/view_capture_metadata_query';
import {Parser} from '@trace_api/parser';
import {Row} from '@trace_processor/query_result';
import {
  makeSpyQueryResult,
  makeSpyRowIterator,
  setupMockIteratorWithRows,
} from '@trace_processor/testing/test_utils';
import {TraceProcessor} from '@trace_processor/trace_processor';

describe('ViewCaptureMetadataQuery', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;
  let mockParser: jasmine.SpyObj<Parser<unknown>>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
      'MockTraceProcessor',
      ['query'],
    );
    mockParser = jasmine.createSpyObj<Parser<unknown>>('MockParser', [
      'getDescriptors',
    ]);
  });

  it('should extract metadata from trace descriptors and processor', async () => {
    mockParser.getDescriptors.and.returnValue(['com.example.app@MyWindow']);

    const mockRows: Row[] = [{'package_name': 'com.example.app'}];

    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);

    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new ViewCaptureMetadataQuery();
    const result = await query.execute(mockTraceProcessor, mockParser);

    expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/android_viewcapture/),
    );
    expect(mockTraceProcessor.query).toHaveBeenCalledWith(
      jasmine.stringMatching(/com.example.app@MyWindow/),
    );

    expect(result).toEqual({
      packageName: 'com.example.app',
      windowName: 'com.example.app@MyWindow',
    });
  });

  it('should return empty package name if query result is empty', async () => {
    mockParser.getDescriptors.and.returnValue(['window123']);

    const mockRows: Row[] = [];
    const rowIterator = makeSpyRowIterator();
    setupMockIteratorWithRows(rowIterator, mockRows);
    const mockQueryResult = makeSpyQueryResult(rowIterator);

    mockTraceProcessor.query.and.resolveTo(mockQueryResult);

    const query = new ViewCaptureMetadataQuery();
    const result = await query.execute(mockTraceProcessor, mockParser);

    expect(result).toEqual({
      packageName: '',
      windowName: 'window123',
    });
  });
});

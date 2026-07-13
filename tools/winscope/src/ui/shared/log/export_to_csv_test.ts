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
import {Analytics} from '@logging/analytics';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {LogFieldValue} from '@ui/shared/log/ui_data_log';
import {makeWarningExportTooLarge, makeWarningFailedToExportToCsv, makeWarningNoResultsToExport} from '@ui/trace_loading/warnings';

import {exportToCsv} from './export_to_csv';
import {ColumnSpec, LogEntry, LogField, LogHeader} from './ui_data_log';

describe('ExportToCsv', () => {
  const spec1: ColumnSpec = {name: 'Col, 1', cssClass: 'col1'};
  const spec2: ColumnSpec = {name: 'Col "2"', cssClass: 'col2'};
  const headers = [new LogHeader(spec1), new LogHeader(spec2)];
  const traceType = TraceType.PROTO_LOG;

  it('formats table to csv with proper escaping and formatting', async () => {
    const entry = createEntry('val\n1', [
      'item1',
      {propertyValue: 'item2', tooltip: '', onClick: () => {}},
    ]);
    const downloadSpy = jasmine.createSpy('downloadCsv');
    await exportToCsv(headers, [entry], 'test.csv', undefined, downloadSpy);
    const expected =
        '\ufeffTimestamp,"Col, 1","Col ""2"""\n"1970-01-01, 00:00:00.100","val\n1",item1item2';
    expect(downloadSpy).toHaveBeenCalledWith(expected, 'test.csv');
  });

  it('warns when no results to export', async () => {
    const userNotifierChecker = new UserNotifierChecker();
    const downloadSpy = jasmine.createSpy('downloadCsv');
    const analyticsSpy = spyOn(Analytics.Tracing, 'logTraceExportFailed');
    await exportToCsv(headers, [], 'test.csv', traceType, downloadSpy);
    userNotifierChecker.expectNotified([makeWarningNoResultsToExport()]);
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(analyticsSpy).toHaveBeenCalledTimes(1);
  });

  it('warns when too many results to export', async () => {
    const userNotifierChecker = new UserNotifierChecker();
    const downloadSpy = jasmine.createSpy('downloadCsv');
    const analyticsSpy = spyOn(Analytics.Tracing, 'logTraceExportFailed');
    const manyEntries = new Array(100001).fill(createEntry('a', 'b'));
    await exportToCsv(headers, manyEntries, 'test.csv', traceType, downloadSpy);
    userNotifierChecker.expectNotified([makeWarningExportTooLarge(100000)]);
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(analyticsSpy).toHaveBeenCalledTimes(1);
  });

  it('warns when export fails', async () => {
    const userNotifierChecker = new UserNotifierChecker();
    const errorMessage = 'Download error';
    const downloadSpy =
        jasmine.createSpy('downloadCsv').and.throwError(errorMessage);
    const analyticsSpy = spyOn(Analytics.Tracing, 'logTraceExportFailed');
    const entry = createEntry('a', 'b');
    await exportToCsv(headers, [entry], 'test.csv', traceType, downloadSpy);
    userNotifierChecker.expectNotified(
        [makeWarningFailedToExportToCsv(errorMessage)]);
    expect(analyticsSpy).toHaveBeenCalledTimes(1);
  });

  it('downloads csv when entries exist', async () => {
    const entry = createEntry('a', 'b');
    const downloadSpy =
        jasmine.createSpy('downloadCsv').and.returnValue(Promise.resolve());
    const analyticsSpy = spyOn(Analytics.Tracing, 'logTraceExportedToCsv');
    await exportToCsv(headers, [entry], 'test.csv', traceType, downloadSpy);
    expect(downloadSpy)
        .toHaveBeenCalledWith(
            '\ufeffTimestamp,"Col, 1","Col ""2"""\n"1970-01-01, 00:00:00.100",a,b',
            'test.csv');
    expect(analyticsSpy).toHaveBeenCalledTimes(1);
  });

  function createEntry(val1: LogFieldValue, val2: LogFieldValue): LogEntry {
    const tree = new HierarchyTreeBuilder().setId('').setName('').build();
    const trace = new TraceBuilder<HierarchyTreeNode>()
                      .setType(TraceType.PROTO_LOG)
                      .setEntries([tree])
                      .setTimestamps([makeRealTimestamp(100000000n)])
                      .build();
    const traceEntry = trace.getEntry(0);
    return new LogEntry(traceEntry, [
      new LogField(spec1, val1),
      new LogField(spec2, val2),
    ]);
  }
});

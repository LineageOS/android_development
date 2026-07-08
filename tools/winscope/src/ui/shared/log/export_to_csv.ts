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

import {Timestamp} from '@common/time/time';
import {Downloader} from '@compat/download';
import {Analytics} from '@logging/analytics';
import {UserNotifier} from '@services/user_notifier';
import {TraceType} from '@trace_api/trace_type';
import {makeWarningExportTooLarge, makeWarningFailedToExportToCsv, makeWarningNoResultsToExport} from '@ui/trace_loading/warnings';

import {ClickableProperty, LogEntry, LogHeader} from './ui_data_log';

/**
 * Exports the given log entries to a CSV file.
 */
export async function exportToCsv(
    headers: LogHeader[],
    entries: LogEntry[],
    fileName: string,
    traceType?: TraceType,
    downloadCsv =
        async (csvContent: string, name: string) => {
          await new Downloader().downloadCsv(csvContent, name);
        },
    ): Promise<void> {
  try {
    if (entries.length === 0) {
      UserNotifier.add(makeWarningNoResultsToExport()).notify();
      Analytics.Tracing.logTraceExportFailed(
          traceType !== undefined ? TraceType[traceType] : undefined);
      return;
    }

    const MAX_ROWS = 100000;
    if (entries.length > MAX_ROWS) {
      UserNotifier.add(makeWarningExportTooLarge(MAX_ROWS)).notify();
      Analytics.Tracing.logTraceExportFailed(
          traceType !== undefined ? TraceType[traceType] : undefined);
      return;
    }

    const csvContent = formatTableToCsv(headers, entries);
    await downloadCsv('\ufeff' + csvContent, fileName);
    Analytics.Tracing.logTraceExportedToCsv(
        traceType !== undefined ? TraceType[traceType] : undefined);
  } catch (e) {
    UserNotifier
        .add(
            makeWarningFailedToExportToCsv(e instanceof Error ? e.message : ''),
            )
        .notify();
    Analytics.Tracing.logTraceExportFailed(
        traceType !== undefined ? TraceType[traceType] : undefined);
  }
}

function formatTableToCsv(headers: LogHeader[], entries: LogEntry[]): string {
  const includeTimestamp = entries.length > 0 &&
      entries[0].formatForClipboard(false).split('\t').length >
          entries[0].fields.length &&
      entries[0].traceEntry?.hasValidTimestamp?.() &&
      headers.every(
          (h) => h.spec.name.toLowerCase() !== 'timestamp' &&
              h.spec.name.toLowerCase() !== 'time' &&
              h.spec.name.toLowerCase() !== 'ts');

  const headerRow = headers.map((h) => escapeCsv(h.spec.name));
  if (includeTimestamp) {
    headerRow.unshift(escapeCsv('Timestamp'));
  }

  const rows = entries.map((entry) => {
    const rowFields = entry.fields.map((field) => {
      const value = field.value;
      if (value instanceof Timestamp) {
        return escapeCsv(value.format());
      }
      if (Array.isArray(value)) {
        const stringValue =
            value
                .map((item) => {
                  if (typeof item === 'object' && item !== null &&
                      'propertyValue' in item) {
                    return (item as ClickableProperty).propertyValue;
                  }
                  return String(item);
                })
                .join('');
        return escapeCsv(stringValue);
      }
      return escapeCsv(String(value ?? ''));
    });

    if (includeTimestamp) {
      rowFields.unshift(escapeCsv(entry.traceEntry.getTimestamp().format()));
    }
    return rowFields;
  });

  return [
    headerRow.join(','),
    ...rows.map((r) => r.join(',')),
  ].join('\n');
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') ||
      value.includes('\r')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

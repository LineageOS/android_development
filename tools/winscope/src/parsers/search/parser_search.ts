/*
 * Copyright (C) 2024 The Android Open Source Project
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

import {assertDefined} from '@common/assert';
import {NOT_IMPLEMENTED_ERROR} from '@common/errors';
import {INVALID_TIME_NS, Timestamp} from '@common/time/time';
import {TimestampConverter} from '@common/time/timestamp_converter';
import {Analytics} from '@logging/analytics';
import {makeWarningTraceSearchQueryFailed} from '@parsers/helpers/warnings';
import {UserNotifier} from '@services/user_notifier';
import {CoarseVersion} from '@trace_api/coarse_version';
import {
  CustomQueryParserResultTypeMap,
  CustomQueryType,
} from '@trace_api/custom_query';
import {AbsoluteEntryIndex, EntriesRange} from '@trace_api/index_types';
import {Parser} from '@trace_api/parser';
import {TraceType} from '@trace_api/trace_type';
import {QueryResult, QueryResults} from '@trace_processor/query_result';
import {RawDataQueryResult} from '@trace_processor/raw_data_query_result';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';

/**
 * A parser for search traces.
 */
export class ParserSearch implements Parser<QueryResult> {
  private queryResult?: QueryResult;
  private timestamps: Timestamp[] = [];
  private hasValidTimestamps = false;

  constructor(
    private readonly query: string,
    private timestampConverter: TimestampConverter,
    private readonly tsColumn = 'ts',
  ) {}

  onDestroy() {
    // do nothing
  }

  getCoarseVersion(): CoarseVersion {
    return CoarseVersion.LATEST;
  }

  getTraceType(): TraceType {
    return TraceType.SEARCH;
  }

  isPerfetto(): boolean {
    return true;
  }

  getLengthEntries(): number {
    const queryResult = this.validateQueryResult();
    const numRows = queryResult.numRows();
    if (numRows === 0 || !this.hasValidTimestamps) {
      return 1;
    }
    return numRows;
  }

  getTimestamps(): Timestamp[] {
    return this.timestamps;
  }

  async getEntry(_: AbsoluteEntryIndex): Promise<QueryResult> {
    return this.validateQueryResult();
  }

  getAllEntries(): Promise<QueryResult[]> {
    throw NOT_IMPLEMENTED_ERROR;
  }

  getRangeOfEntries(_: EntriesRange): Promise<QueryResult[]> {
    throw NOT_IMPLEMENTED_ERROR;
  }

  getQueryResults(
    _: EntriesRange,
  ): Promise<QueryResults<QueryResult | RawDataQueryResult>> {
    throw NOT_IMPLEMENTED_ERROR;
  }

  customQuery<Q extends CustomQueryType>(
    _: Q,
  ): Promise<CustomQueryParserResultTypeMap[Q]> {
    throw NOT_IMPLEMENTED_ERROR;
  }

  getDescriptors(): string[] {
    return [this.query];
  }

  getTableName(): string {
    throw new Error('Not implemented');
  }

  getEntryIndexToRowIdMap(): number[] {
    throw new Error('Not implemented');
  }

  getRealToMonotonicTimeOffsetNs(): bigint | undefined {
    return undefined;
  }

  getRealToBootTimeOffsetNs(): bigint | undefined {
    return undefined;
  }

  async parse() {
    const tp = TraceProcessorFactory.getSingleInstance();
    try {
      this.queryResult = await tp.query(this.query);
      let hasValidTimestamps = false;
      if (this.hasTimestampColumn() && this.queryResult.numRows() > 0) {
        for (const it = this.queryResult.iter({}); it.valid(); it.next()) {
          const maybeNs = it.get(this.tsColumn);
          if (typeof maybeNs !== 'bigint' || maybeNs === INVALID_TIME_NS) {
            this.timestamps.push(this.timestampConverter.makeZeroTimestamp());
          } else {
            hasValidTimestamps = true;
            this.timestamps.push(
              this.timestampConverter.makeTimestampFromBootTimeNs(maybeNs),
            );
          }
        }
      } else {
        this.timestamps.push(this.timestampConverter.makeZeroTimestamp());
      }
      this.hasValidTimestamps = hasValidTimestamps;
    } catch (e) {
      Analytics.TraceSearch.logQueryFailure();
      UserNotifier.add(
        makeWarningTraceSearchQueryFailed((e as Error).message),
      ).notify();
      throw e;
    }
  }

  private hasTimestampColumn(): boolean {
    return this.queryResult?.columns().includes(this.tsColumn) ?? false;
  }

  private validateQueryResult(): QueryResult {
    return assertDefined(
      this.queryResult,
      () => 'Attempted to retrieve query result before running search query.',
    );
  }
}

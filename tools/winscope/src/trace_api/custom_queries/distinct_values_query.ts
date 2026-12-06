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

import {CustomQuery} from '@trace_api/custom_query';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Queries the trace processor for all args in a given arg set.
 */
export class DistinctValuesQuery implements CustomQuery<string[]> {
  constructor(
    private readonly tableName: string,
    readonly columns: string[],
    private readonly nullString = 'N/A',
  ) {}

  async execute(traceProcessor: TraceProcessor): Promise<string[]> {
    const uniqueValueCol = 'unique_value';
    const sql =
      this.columns
        .map((col) => {
          return `SELECT DISTINCT ${col} AS ${uniqueValueCol} 
                            FROM ${this.tableName}`;
        })
        .join(' UNION ') + ` ORDER BY ${uniqueValueCol}`;

    const rows = await traceProcessor.query(sql);
    if (rows.numRows() === 0) {
      return [];
    }

    const options: string[] = [];
    for (const it = rows.iter({}); it.valid(); it.next()) {
      const val = it.get(uniqueValueCol);
      const option =
        val !== null && val !== undefined ? val.toString() : this.nullString;
      options.push(option);
    }
    return options;
  }
}

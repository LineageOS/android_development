/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {ColumnType} from '@trace_api/column_type';
import {DistinctValuesQuery} from '@trace_api/custom_queries/distinct_values_query';
import {CustomQuery} from '@trace_api/custom_query';
import {Trace} from '@trace_api/trace';
import {TraceProcessor} from '@trace_processor/trace_processor';

export class ProtologLocationFilterValuesQuery
  implements CustomQuery<string[]>
{
  constructor(
    private readonly columnName: string,
    private readonly tableName: string,
  ) {}

  async execute(traceProcessor: TraceProcessor): Promise<string[]> {
    const values = await new DistinctValuesQuery(
      this.tableName,
      [this.columnName],
      '<NO_LOC>',
    ).execute(traceProcessor);

    return Array.from(
      new Set(
        values.map((value) => {
          const startOfLineNumber = value.lastIndexOf(':');
          return startOfLineNumber === -1
            ? value
            : value.slice(0, startOfLineNumber);
        }),
      ),
    );
  }
}

/**
 * Represents the different types of columns available in a ProtoLog table.
 * Each enum value corresponds to a specific field within a ProtoLog entry
 * that can be displayed as a column.
 */
export class ProtologColumnType implements ColumnType {
  static readonly VALUE_NA = 'N/A';
  static readonly NO_LOC = '<NO_LOC>';
  static readonly TS: ProtologColumnType = new ProtologColumnType('ts');
  static readonly LEVEL: ProtologColumnType = new ProtologColumnType(
    'level',
    ProtologColumnType.VALUE_NA,
  );
  static readonly TAG: ProtologColumnType = new ProtologColumnType(
    'tag',
    ProtologColumnType.VALUE_NA,
  );
  static readonly LOCATION: ProtologColumnType = new ProtologColumnType(
    'location',
    ProtologColumnType.NO_LOC,
    'Location information (file and line) is unavailable. This is because ProtoLog entries are only preprocessed to include source locations when logged from Java files with a configured protologtool genrule. Kotlin files are not currently supported for this preprocessing.',
  );
  static readonly MESSAGE: ProtologColumnType = new ProtologColumnType(
    'message',
    ProtologColumnType.VALUE_NA,
  );

  static readonly COLUMNS = [
    ProtologColumnType.TS,
    ProtologColumnType.LEVEL,
    ProtologColumnType.TAG,
    ProtologColumnType.LOCATION,
    ProtologColumnType.MESSAGE,
  ];

  constructor(
    readonly name: string,
    readonly emptyValue?: string,
    readonly tooltip?: string,
  ) {}

  get fieldName(): string {
    return this.name;
  }

  customQuery(trace: Trace<unknown>): CustomQuery<string[]> | undefined {
    if (this === ProtologColumnType.TS || this === ProtologColumnType.MESSAGE) {
      return undefined;
    }
    const tableName = trace.getTableName();
    if (this === ProtologColumnType.LOCATION) {
      return new ProtologLocationFilterValuesQuery(this.name, tableName);
    }
    return new DistinctValuesQuery(tableName, [this.name]);
  }
}

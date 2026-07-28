/*
 * Copyright (C) 2023 The Android Open Source Project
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

import {AbsoluteEntryIndex} from '@trace_api/index_types';
import {QueryResult} from '@trace_processor/query_result';
import {TraceProcessor} from '@trace_processor/trace_processor';

export async function queryArgsForEntry(
  traceProcessor: TraceProcessor,
  tableName: string,
  entryIndexToRowIdMap: number[],
  entryIndex: AbsoluteEntryIndex,
): Promise<QueryResult> {
  const rowId = entryIndexToRowIdMap[entryIndex];
  const sql = `
      SELECT
          args.key,
          args.value_type,
          args.int_value,
          args.string_value,
          args.real_value
      FROM ${tableName} AS tbl
      INNER JOIN args ON tbl.arg_set_id = args.arg_set_id
      WHERE tbl.id = ${rowId};
    `;
  return await traceProcessor.query(sql);
}

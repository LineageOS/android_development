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

import {
  assertBigInt,
  assertBigIntOrUndefined,
  assertString,
  assertTrue,
} from '@common/assert';
import {UserWarning} from '@messaging/user_warning';
import {UserNotifier} from '@services/user_notifier';
import {CustomQuery, CustomQueryTraceEntry} from '@trace_api/custom_query';
import {EntriesRange} from '@trace_api/index_types';
import {Trace} from '@trace_api/trace';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Custom query for getting the vsync id of all entries in the trace.
 */
export class VsyncIdQuery
  implements CustomQuery<Array<CustomQueryTraceEntry<bigint>>>
{
  async execute(
    traceProcessor: TraceProcessor,
    trace: Trace<unknown>,
  ): Promise<Array<CustomQueryTraceEntry<bigint>>> {
    const tableName = trace.getTableName();
    const entryIndexToRowIdMap = trace.getEntryIndexToRowIdMap();
    const startIndex =
      trace.lengthEntries > 0 ? trace.getEntry(0).getIndex() : 0;
    const entriesRange = {
      start: startIndex,
      end: startIndex + trace.lengthEntries,
    };

    const vsyncIds = await queryVsyncId(
      traceProcessor,
      tableName,
      entryIndexToRowIdMap,
      entriesRange,
    );

    return vsyncIds.map((vsyncId, index) => {
      const traceEntry = trace.getEntry(index);
      return {
        getValue: () => vsyncId,
        getFramesRange: () => traceEntry.getFramesRange(),
        getIndex: () => traceEntry.getIndex(),
        getTimestamp: () => traceEntry.getTimestamp(),
      };
    });
  }
}

export async function queryVsyncId(
  traceProcessor: TraceProcessor,
  tableName: string,
  entryIndexToRowIdMap: number[],
  entriesRange: EntriesRange,
  createVsyncIdQuery: (
    tableName: string,
    minRowId: number,
    maxRowId: number,
  ) => string = createDefaultVsyncIdQuery,
): Promise<bigint[]> {
  if (entriesRange.start === entriesRange.end) {
    return [];
  }

  let minRowId = Number.MAX_VALUE;
  let maxRowId = Number.MIN_VALUE;
  for (
    let entryIndex = entriesRange.start;
    entryIndex < entriesRange.end;
    ++entryIndex
  ) {
    const rowId = entryIndexToRowIdMap[entryIndex];
    minRowId = Math.min(minRowId, rowId);
    maxRowId = Math.max(maxRowId, rowId);
  }
  const numEntries = maxRowId - minRowId + 1;

  const sql = createVsyncIdQuery(tableName, minRowId, maxRowId);
  const result = await traceProcessor.query(sql);

  const vsyncIdOrderedByRow: bigint[] = [];
  let curRowId = BigInt(minRowId);
  for (const it = result.iter({}); it.valid(); it.next()) {
    const id = assertBigInt(it.get('id'));
    while (curRowId < id) {
      // Handle missing table rows that don't have a vsync_id
      vsyncIdOrderedByRow.push(-1n);
      curRowId++;
    }
    assertTrue(
      curRowId === id,
      () => 'query for vsyncId contains duplicate rows with the same id',
    );
    const value = assertBigIntOrUndefined(it.get('int_value'));
    const valueType = assertString(it.get('value_type'));
    assertTrue(
      valueType === 'uint' || valueType === 'int',
      () => 'expected vsync_id to have integer type',
    );
    vsyncIdOrderedByRow.push(value ?? -1n);
    curRowId++;
  }
  while (curRowId <= maxRowId) {
    // Handle missing table rows at the end of the trace
    vsyncIdOrderedByRow.push(-1n);
    curRowId++;
  }

  if (vsyncIdOrderedByRow.includes(-1n)) {
    UserNotifier.add(makeWarningMissingVsyncId(tableName));
  }

  const vsyncIdOrderedByEntry: bigint[] = [];
  for (
    let entryIndex = entriesRange.start;
    entryIndex < entriesRange.end;
    ++entryIndex
  ) {
    const rowId = entryIndexToRowIdMap[entryIndex];
    const vsyncId = vsyncIdOrderedByRow[rowId - minRowId];
    vsyncIdOrderedByEntry.push(vsyncId);
  }

  return vsyncIdOrderedByEntry;
}

// Creates a sql query for the vsync_id of the table rows that have
// an id in the range [minRowId, maxRowId]. The query may be created in a way
// where rows that don't have a vsync_id can be omitted from the query result.
function createDefaultVsyncIdQuery(
  tableName: string,
  minRowId: number,
  maxRowId: number,
): string {
  return `
      SELECT
        tbl.id AS id,
        args.key,
        args.value_type,
        args.int_value
      FROM ${tableName} AS tbl
      INNER JOIN args ON tbl.arg_set_id = args.arg_set_id
      WHERE
        tbl.id BETWEEN ${minRowId} AND ${maxRowId}
        AND args.key = 'vsync_id'
        ORDER BY tbl.id;
    `;
}

/**
 * A warning for a missing vsync ID.
 */
export function makeWarningMissingVsyncId(tableName: string) {
  return new UserWarning(
    'missing vsync id',
    `missing vsync_id value for one or more entries in ${tableName}`,
  );
}

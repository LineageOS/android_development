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
import {QueryResult} from '@trace_processor/query_result';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Queries the trace processor for all args in a given arg set.
 */
export class ArgsQuery implements CustomQuery<QueryResult> {
  constructor(private readonly argSetId: number) {}

  async execute(traceProcessor: TraceProcessor): Promise<QueryResult> {
    const sql = `
      SELECT
          key,
          value_type,
          int_value,
          string_value,
          real_value
      FROM args WHERE args.arg_set_id = ${this.argSetId};
    `;
    return await traceProcessor.query(sql);
  }
}

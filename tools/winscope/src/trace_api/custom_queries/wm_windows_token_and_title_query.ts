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

import {assertBigIntOrUndefined, assertStringOrUndefined} from '@common/assert';
import {CustomQuery} from '@trace_api/custom_query';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Custom query for getting the token and title of all windows in the trace.
 */
export class WmWindowsTokenAndTitleQuery
  implements CustomQuery<Array<{token: number; title: string}>>
{
  async execute(
    traceProcessor: TraceProcessor,
  ): Promise<Array<{token: number; title: string}>> {
    const sql = `SELECT DISTINCT token, title 
        FROM android_windowmanager_windowcontainer;`;
    const queryResult = await traceProcessor.query(sql);
    const result: Array<{token: number; title: string}> = [];
    for (const it = queryResult.iter({}); it.valid(); it.next()) {
      const token = assertBigIntOrUndefined(it.get('token') ?? undefined);
      const title = assertStringOrUndefined(it.get('title') ?? undefined);

      if (token !== undefined && title !== undefined) {
        result.push({token: Number(token), title});
      }
    }
    return result;
  }
}

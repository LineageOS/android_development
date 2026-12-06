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
import {Parser} from '@trace_api/parser';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Custom query for getting the package name and window name from the view
 * capture trace.
 */
export class ViewCaptureMetadataQuery
  implements CustomQuery<{packageName: string; windowName: string}>
{
  async execute(
    traceProcessor: TraceProcessor,
    parser: Parser<unknown>,
  ): Promise<{packageName: string; windowName: string}> {
    const windowName = parser.getDescriptors()[0];
    const sql = `SELECT DISTINCT package_name
        FROM android_viewcapture
        WHERE window_name = '${windowName}'`;
    const result = await traceProcessor.query(sql);
    let packageName = '';
    const iter = result.iter({});
    if (iter.valid()) {
      packageName = iter.get('package_name') as string;
    }
    return {
      packageName,
      windowName,
    };
  }
}

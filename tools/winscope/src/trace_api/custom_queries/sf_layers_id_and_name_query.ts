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
 * Custom query for getting the layer id and name from the surface flinger
 * trace.
 */
export class SfLayersIdAndNameQuery
  implements CustomQuery<Array<{id: number; name: string}>>
{
  async execute(
    traceProcessor: TraceProcessor,
  ): Promise<Array<{id: number; name: string}>> {
    const sql =
      'SELECT DISTINCT layer_id, layer_name FROM surfaceflinger_layer';
    const result = await traceProcessor.query(sql);
    const layers: Array<{id: number; name: string}> = [];
    for (const it = result.iter({}); it.valid(); it.next()) {
      layers.push({
        id: Number(it.get('layer_id')),
        name: it.get('layer_name') as string,
      });
    }
    return layers;
  }
}

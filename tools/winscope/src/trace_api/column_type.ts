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
import {Trace} from '@trace_api/trace';

/**
 * Interface for representing a column type in a trace table.
 *
 * @property name The name of the column type.
 * @property customQuery A custom query to execute for the column type.
 */
export declare interface ColumnType {
  readonly name: string;
  customQuery(trace: Trace<unknown>): CustomQuery<string[]>|undefined;
}

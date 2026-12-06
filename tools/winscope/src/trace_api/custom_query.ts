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

import {Timestamp} from '@common/time/time';
import {TraceProcessor} from '@trace_processor/trace_processor';

import {AbsoluteEntryIndex, FramesRange} from './index_types';
import {Parser} from './parser';

/**
 * Interface for custom queries.
 */
export interface CustomQuery<T> {
  execute(traceProcessor: TraceProcessor, parser: Parser<unknown>): Promise<T>;
}

/**
 * Interface for custom query trace entries. This is used to represent a single
 * entry in the trace that is returned by a custom query.
 */
export declare interface CustomQueryTraceEntry<U> {
  getValue(): U;
  getFramesRange(): FramesRange | undefined;
  getIndex(): AbsoluteEntryIndex;
  getTimestamp(): Timestamp;
}

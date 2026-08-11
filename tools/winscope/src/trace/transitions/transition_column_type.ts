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

import {ColumnType} from '@trace_api/column_type';
import {CustomQuery} from '@trace_api/custom_query';
import {Trace} from '@trace_api/trace';

/**
 * Column types for the Transitions viewer.
 */
export class TransitionColumnType implements ColumnType {
  static readonly ID = new TransitionColumnType('id');
  static readonly TYPE = new TransitionColumnType('type');
  static readonly SEND_TIME = new TransitionColumnType('send_time');
  static readonly DISPATCH_TIME = new TransitionColumnType('dispatch_time');
  static readonly DURATION = new TransitionColumnType('duration');
  static readonly HANDLER = new TransitionColumnType('handler');
  static readonly PARTICIPANTS = new TransitionColumnType('participants');
  static readonly FLAGS = new TransitionColumnType('flags');
  static readonly STATUS = new TransitionColumnType('status');

  constructor(readonly name: string) {}

  customQuery(trace: Trace<unknown>): CustomQuery<string[]> | undefined {
    return undefined;
  }
}

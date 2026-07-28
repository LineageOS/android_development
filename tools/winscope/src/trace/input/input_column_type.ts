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
import {CustomQuery} from '@trace_api/custom_query';
import {Trace} from '@trace_api/trace';

/**
 * Represents the different types of columns available in an input trace table.
 * These columns help categorize and display various properties of input events,
 * such as the event type, source device, action performed, and associated
 * windows.
 */
export class InputColumnType implements ColumnType {
  static readonly EVENT_TYPE = new InputColumnType('event_type');
  static readonly SOURCE = new InputColumnType('source');
  static readonly ACTION = new InputColumnType('action');
  static readonly DEVICE_ID = new InputColumnType('device_id');
  static readonly DISPLAY_ID = new InputColumnType('display_id');
  static readonly DETAILS = new InputColumnType('details');
  static readonly WINDOWS = new InputColumnType('windows');

  private constructor(readonly name: string) {}

  customQuery(trace: Trace<unknown>): CustomQuery<string[]>|undefined {
    return undefined;
  }
}

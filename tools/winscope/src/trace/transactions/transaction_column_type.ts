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
import {DistinctValuesQuery} from '@trace_api/custom_queries/distinct_values_query';
import {CustomQuery} from '@trace_api/custom_query';
import {Trace} from '@trace_api/trace';

/**
 * Represents the different types of columns available when displaying
 * transaction trace data. Each enum value corresponds to a specific piece of
 * information about a transaction, such as its ID, VSYNC ID, process ID, or
 * layer/display ID.
 */
export class TransactionColumnType implements ColumnType {
  static readonly TRANSACTION_ID = new TransactionColumnType('transaction_id');
  static readonly VSYNC_ID = new TransactionColumnType('vsync_id');
  static readonly PID = new TransactionColumnType('pid');
  static readonly UID = new TransactionColumnType('uid');
  static readonly PROCESS = new TransactionColumnType('process_name');
  static readonly TRANSACTION_TYPE = new TransactionColumnType(
    'transaction_type',
  );
  static readonly LAYER_OR_DISPLAY_ID = new TransactionColumnType(
    'layer_or_display_id',
  );
  static readonly FLAGS = new TransactionColumnType('flag');

  constructor(readonly name: string) {}

  customQuery(trace: Trace<unknown>): CustomQuery<string[]> {
    let tableName: string;
    if (this === TransactionColumnType.VSYNC_ID) {
      tableName = trace.getTableName();
    } else if (this === TransactionColumnType.FLAGS) {
      tableName = 'android_surfaceflinger_transaction_flag';
    } else {
      tableName = '__transaction_with_process';
    }

    return new DistinctValuesQuery(tableName, [this.name], undefined);
  }
}

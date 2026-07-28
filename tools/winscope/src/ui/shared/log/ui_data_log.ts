/*
 * Copyright (C) 2024 The Android Open Source Project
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
import {ColumnType} from '@trace_api/column_type';
import {TraceEntry} from '@trace_api/trace';
import {LazyPropertiesStrategyType} from '@tree_node/properties_provider';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {FlattenedTreeRow} from '@ui/shared/tree/flattened_tree_row';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';

import {LogFilter} from './log_filters';

/**
 * An interface for UI data log.
 */
export interface UiDataLog {
  headers: LogHeader[];
  entries: LogEntry[];
  selectedIndex: undefined | number;
  scrollToIndex: undefined | number;
  currentIndex: undefined | number;
  isFetchingData: boolean;
  checkScrollViewportCount: number;
  propertyNodes?: Array<FlattenedTreeRow<UiPropertyTreeNode>> | undefined;
  propertiesUserOptions?: UserOptions;
  propertiesFilter?: TextFilter;
  isDarkMode?: boolean;
  searchMatches?: number[];
}

/**
 * An interface for column specification.
 */
export declare interface ColumnSpec {
  name: string;
  cssClass: string;
  columnType?: ColumnType;
  canCopy?: boolean;
  canFilterBySingleOption?: boolean;

  makeLogFilter?(): LogFilter|undefined;
}

/**
 * A class for log header.
 */
export class LogHeader {
  constructor(
    public spec: ColumnSpec,
    public filter?: LogFilter,
  ) {}
}

/**
 * An class for log entry.
 */
export class LogEntry<T = unknown> {
  readonly traceEntry: TraceEntry<T>;
  readonly fields: LogField[];
  readonly getPropertiesTree: LazyPropertiesStrategyType | undefined;
  private readonly columnDenylistForCopy: ColumnType[];

  constructor(
    traceEntry: TraceEntry<T>,
    fields: LogField[],
    getPropertiesTree?: LazyPropertiesStrategyType,
    columnDenylistForCopy: ColumnType[] = [],
  ) {
    this.traceEntry = traceEntry;
    this.fields = fields;
    this.getPropertiesTree = getPropertiesTree;
    this.columnDenylistForCopy = columnDenylistForCopy;
  }

  formatForClipboard(timeOnly: boolean): string {
    const timestamp = this.traceEntry.getTimestamp().format(timeOnly);

    const fieldValues = this.fields
      .filter(
        (field) =>
          field.spec.columnType === undefined ||
          !this.columnDenylistForCopy.includes(field.spec.columnType),
      )
      .map((field) => {
        const value = field.value;
        let stringValue: string;
        if (Array.isArray(value)) {
          stringValue = value
            .map((item) => {
              if (typeof item === 'string') {
                return item;
              }
              return item.propertyValue;
            })
            .join('');
        } else {
          stringValue = field.format(timeOnly);
        }

        return stringValue.replace(/\n/g, '\t');
      });

    const allColumns: string[] = [timestamp, ...fieldValues];
    return allColumns.join('\t');
  }
}

/**
 * A class for log field.
 */
export class LogField {
  constructor(
    readonly spec: ColumnSpec,
    readonly value: LogFieldValue,
    readonly icon?: string,
    readonly iconColor?: string,
    readonly propagateEntryTimestamp?: boolean,
    readonly tooltip?: string,
  ) {}

  format(timeOnly = false): string {
    if (this.value instanceof Timestamp) {
      return this.value.format(timeOnly);
    }
    if (Array.isArray(this.value)) {
      return this.value
        .map((item) => (typeof item === 'string' ? item : item.propertyValue))
        .join('');
    }
    return this.value.toString();
  }

  getFilterValueMatch(): string {
    return this.format();
  }
}

/**
 * A type for log field value.
 */
export type LogFieldValue =
  | string
  | number
  | Timestamp
  | Array<string | ClickableProperty>;

/**
 * An interface for clickable property.
 */
export interface ClickableProperty {
  propertyValue: string;
  tooltip: string | undefined;
  onClick: () => void | Promise<void>;
}

/**
 * A class for log filter change detail.
 */
export class LogFilterChangeDetail {
  constructor(
    public header: LogHeader,
    public value: string[],
  ) {}
}

/**
 * A class for log text filter change detail.
 */
export class LogTextFilterChangeDetail {
  constructor(
    public header: LogHeader,
    public filter: TextFilter,
  ) {}
}

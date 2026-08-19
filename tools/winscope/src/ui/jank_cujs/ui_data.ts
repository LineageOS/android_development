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

import {LogEntry, LogHeader, UiDataLog} from '@ui/shared/log/ui_data_log';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {FlattenedTreeRow} from '@ui/shared/tree/flattened_tree_row';
import {TextFilter} from '@ui/shared/user_input/text_filter';

/**
 * A class that stores the UI data for the Jank CUJs module.
 */
export class UiData implements UiDataLog {
  constructor(
    public headers: LogHeader[],
    public entries: LogEntry[],
    public currentIndex: undefined | number,
    public selectedIndex: undefined | number,
    public scrollToIndex: undefined | number,
    public propertyNodes:
      | undefined
      | Array<FlattenedTreeRow<UiPropertyTreeNode>>,
  ) {}

  isFetchingData = false;
  checkScrollViewportCount = 0;
  propertiesFilter = new TextFilter();

  static createEmpty() {
    return new UiData([], [], undefined, undefined, undefined, undefined);
  }
}

/**
 * A class that stores the status of a CUJ.
 */
export enum CujStatus {
  EXECUTED = 'EXECUTED',
  CANCELLED = 'CANCELLED',
}

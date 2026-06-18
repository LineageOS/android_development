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

import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {ColumnSpec, LogField} from '@ui/shared/log/ui_data_log';

import {LocationField, UiData} from './ui_data';

describe('UiData Protolog', () => {
  const testSpec: ColumnSpec = {name: 'test-spec', cssClass: 'test-class'};

  it('createEmpty creates correct UiData', () => {
    const uiData = UiData.createEmpty();
    expect(uiData.headers).toEqual([]);
    expect(uiData.entries).toEqual([]);
    expect(uiData.currentIndex).toBeUndefined();
    expect(uiData.selectedIndex).toBeUndefined();
    expect(uiData.scrollToIndex).toBeUndefined();
    expect(uiData.searchMatches).toEqual([]);
    expect(uiData.isFetchingData).toBe(false);
    expect(uiData.checkScrollViewportCount).toBe(0);
  });

  it('LocationField returns correct filter matches', () => {
    const locWithColon = new LocationField(testSpec, 'File.java:123');
    expect(locWithColon.getFilterValueMatch()).toEqual('File.java');

    const locWithoutColon = new LocationField(testSpec, 'File.java');
    expect(locWithoutColon.getFilterValueMatch()).toEqual('File.java');
  });
});

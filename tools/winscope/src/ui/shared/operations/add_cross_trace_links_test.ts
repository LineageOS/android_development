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

import {assertDefined} from '@common/assert';
import {makeElapsedTimestamp} from '@common/time/testing/test_helpers';
import {FixedStringFormatter} from '@trace/formatters';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {
  CrossTraceLinkDef,
  PropertyNameCrossTraceLink,
} from '@ui/shared/viewers/cross_trace_link';
import {AddCrossTraceLinks} from './add_cross_trace_links';

describe('AddCrossTraceLinks', () => {
  let layerIdToName: Map<number, string>;
  let windowTokenToTitle: Map<number, string>;
  let defs: CrossTraceLinkDef[];
  let tree: PropertyTreeNode;

  beforeEach(() => {
    layerIdToName = new Map([
      [1, 'Layer1'],
      [2, 'Layer2'],
    ]);
    windowTokenToTitle = new Map([[0xabc, 'WindowABC']]);
    defs = [
      new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        layerIdToName,
      ),
      new PropertyNameCrossTraceLink(
        ['windowToken'],
        TraceType.WINDOW_MANAGER,
        'wmToken',
        windowTokenToTitle,
      ),
    ];
    tree = new PropertyTreeBuilder()
      .setIsRoot(true)
      .setRootId('test')
      .setName('root')
      .setValue(undefined)
      .build();
  });

  it('adds link for layerId', () => {
    const operation = new AddCrossTraceLinks(
      defs,
      new Traces(),
      () => undefined,
    );
    const layerIdNode = new PropertyTreeBuilder()
      .setIsRoot(false)
      .setRootId('test')
      .setName('layerId')
      .setValue(1)
      .build();
    tree.addOrReplaceChild(layerIdNode);

    const uiTree = UiPropertyTreeNode.from(tree);
    operation.apply(uiTree);

    const layerIdUiNode = assertDefined(uiTree.getChildByName('layerId'));
    expect(layerIdUiNode.formattedValue()).toEqual('1 - Layer1');
    expect(layerIdUiNode.canPropagate()).toBeTrue();
  });

  it('adds link for windowToken', () => {
    const operation = new AddCrossTraceLinks(
      defs,
      new Traces(),
      () => undefined,
    );
    const windowTokenNode = new PropertyTreeBuilder()
      .setIsRoot(false)
      .setRootId('test')
      .setName('windowToken')
      .setValue(0xabc)
      .build();
    tree.addOrReplaceChild(windowTokenNode);

    const uiTree = UiPropertyTreeNode.from(tree);
    operation.apply(uiTree);

    const windowTokenUiNode = assertDefined(
      uiTree.getChildByName('windowToken'),
    );
    // Default formatter prints hex or number. We just want to check if it
    // appends " - WindowABC".
    expect(windowTokenUiNode.formattedValue()).toContain(' - WindowABC');
    expect(windowTokenUiNode.canPropagate()).toBeTrue();
  });

  it('adds out-of-range link', () => {
    const sfTrace = new TraceBuilder<HierarchyTreeNode>()
      .setType(TraceType.SURFACE_FLINGER)
      .setTimestamps([makeElapsedTimestamp(10n), makeElapsedTimestamp(20n)])
      .build();
    const traces = new Traces();
    traces.addTrace(sfTrace);

    const operation = new AddCrossTraceLinks(defs, traces, () =>
      makeElapsedTimestamp(30n),
    );

    const layerIdNode = new PropertyTreeBuilder()
      .setIsRoot(false)
      .setRootId('test')
      .setName('layerId')
      .setValue(1)
      .build();
    tree.addOrReplaceChild(layerIdNode);

    const uiTree = UiPropertyTreeNode.from(tree);
    operation.apply(uiTree);

    const layerIdUiNode = assertDefined(uiTree.getChildByName('layerId'));
    expect(layerIdUiNode.formattedValue()).toEqual('1 - Layer1');
    expect(layerIdUiNode.canPropagate()).toBeFalse();
  });

  it('adds tooltip link if configured', () => {
    const tooltipDefs = new PropertyNameCrossTraceLink(
      ['layerId'],
      TraceType.SURFACE_FLINGER,
      'sfLayerId',
      layerIdToName,
      undefined,
      true,
    );
    const operation = new AddCrossTraceLinks(
      [tooltipDefs],
      new Traces(),
      () => undefined,
    );
    const layerIdNode = new PropertyTreeBuilder()
      .setIsRoot(false)
      .setRootId('test')
      .setName('layerId')
      .setValue(1)
      .build();
    tree.addOrReplaceChild(layerIdNode);

    const uiTree = UiPropertyTreeNode.from(tree);
    operation.apply(uiTree);

    const layerIdUiNode = assertDefined(uiTree.getChildByName('layerId'));
    expect(layerIdUiNode.formattedValue()).toEqual('');
    expect(layerIdUiNode.getTooltip()).toEqual('Layer1');
    expect(layerIdUiNode.canPropagate()).toBeTrue();
  });
});

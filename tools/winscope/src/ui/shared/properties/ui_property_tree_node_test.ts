/*
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {DEFAULT_PROPERTY_FORMATTER} from '@trace/formatters';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {
  makeCalculatedPropertyNode,
  makePropertyNode,
} from '@tree_node/testing/tree_node_test_helpers';

import {UiPropertyTreeNode} from './ui_property_tree_node';

describe('UiPropertyTreeNode', () => {
  let node: PropertyTreeNode;

  beforeEach(() => {
    node = makeCalculatedPropertyNode('1', 'node1', true);
  });

  it('transfers id, name, value and source', () => {
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.id).toEqual(node.id);
    expect(uiNode.name).toEqual(node.name);
    expect(uiNode.getValue()).toEqual(node.getValue());
    expect(uiNode.source).toEqual(node.source);
    expect(uiNode.formattedValue()).toEqual('');
    expect(uiNode.isRoot()).toBeFalse();
  });

  it('transfers formatter', () => {
    node.setFormatter(DEFAULT_PROPERTY_FORMATTER);
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.formattedValue()).toEqual('true');
  });

  it('transfers isRoot property', () => {
    node.setIsRoot(true);
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.isRoot()).toBeTrue();
  });

  it('transfers child relationships', () => {
    const childNode = makePropertyNode('2', 'node2', 2);
    node.addOrReplaceChild(childNode);
    const uiNode = UiPropertyTreeNode.from(node);
    const childUiNode = uiNode.getChildByName('node2');
    expect(childUiNode).toBeInstanceOf(UiPropertyTreeNode);
    expect(childUiNode?.getValue()).toEqual(2);
  });

  it('isLeaf true when formatter set even if children present', () => {
    const childNode = makePropertyNode('2', 'node2', 2);
    node.addOrReplaceChild(childNode);
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.isLeaf()).toBeFalse();
    uiNode.setFormatter(DEFAULT_PROPERTY_FORMATTER);
    expect(uiNode.isLeaf()).toBeTrue();
  });

  it('returns formatted copy value', () => {
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.getCopyText()).toEqual('node1');
    uiNode.setFormatter(DEFAULT_PROPERTY_FORMATTER);
    expect(uiNode.getCopyText()).toEqual('node1: true');
  });

  it('sorts children by name', () => {
    node.addOrReplaceChild(makePropertyNode('id', 'test', 0));
    node.addOrReplaceChild(makePropertyNode('id', '1', 0));
    node.addOrReplaceChild(makePropertyNode('id', '10', 0));
    node.addOrReplaceChild(makePropertyNode('id', 'other', 0));
    node.addOrReplaceChild(makePropertyNode('id', '2', 0));
    const uiNode = UiPropertyTreeNode.from(node);
    expect(uiNode.getAllChildren().map((c) => c.name)).toEqual([
      '1',
      '2',
      '10',
      'other',
      'test',
    ]);
  });
});

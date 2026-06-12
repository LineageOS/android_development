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

import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {OperationChain} from '@tree_node/operation_chain';
import {PropertiesProvider} from '@tree_node/properties_provider';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {treeNodeEqualityTester} from '@tree_node/testing/tree_node_test_helpers';

import {ContainerType} from './container_type';
import {HierarchyTreeBuilderWm} from './hierarchy_tree_builder_wm';

describe('HierarchyTreeBuilderWm', () => {
  let builder: HierarchyTreeBuilderWm;
  let entry: PropertiesProvider;
  let entryPropertiesTree: PropertyTreeNode;

  beforeEach(() => {
    jasmine.addCustomEqualityTester(treeNodeEqualityTester);
    builder = new HierarchyTreeBuilderWm();
    entryPropertiesTree = new PropertyTreeBuilder()
                              .setIsRoot(true)
                              .setRootId('WindowManagerState')
                              .setName('root')
                              .build();
    entry = new PropertiesProvider(
        entryPropertiesTree,
        async () => entryPropertiesTree,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );
  });

  it('throws error if root not set', () => {
    const noEntryError = new Error('root not set');
    expect(() => builder.setChildren([]).build()).toThrow(noEntryError);
  });

  it('throws error if containers not set', () => {
    const noLayersError = new Error('children not set');
    expect(() => builder.setRoot(entry).build()).toThrow(noLayersError);
  });

  it('builds root with no children correctly', () => {
    const root = builder.setRoot(entry).setChildren([]).build();

    const expectedRoot = new HierarchyTreeNode(
        'WindowManagerState root',
        'root',
        new PropertiesProvider(
            entryPropertiesTree,
            async () => entryPropertiesTree,
            undefined,
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            ),
    );

    expect(root).toEqual(expectedRoot);
  });

  it('builds root with children correctly', () => {
    const container1Props =
        new PropertyTreeBuilder()
            .setRootId('RootWindowContainer')
            .setName('1234567 container1')
            .setIsRoot(true)
            .setChildren([
              {name: 'token', value: 1234567},
              {name: 'parentToken', value: undefined},
              {name: 'containerType', value: ContainerType.RootWindowContainer},
            ])
            .build();

    const container1Provider = new PropertiesProvider(
        container1Props,
        async () => container1Props,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );

    const container2Props =
        new PropertyTreeBuilder()
            .setRootId('DisplayContent')
            .setName('7654321 container2')
            .setIsRoot(true)
            .setChildren([
              {name: 'token', value: 7654321},
              {name: 'parentToken', value: 1234567},
              {name: 'containerType', value: ContainerType.DisplayContent},
            ])
            .build();

    const container2Provider = new PropertiesProvider(
        container2Props,
        async () => container2Props,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );

    const root = builder.setRoot(entry)
                     .setChildren([container1Provider, container2Provider])
                     .build();

    const expectedRoot = new HierarchyTreeNode(
        'WindowManagerState root',
        'root',
        new PropertiesProvider(
            entryPropertiesTree,
            async () => entryPropertiesTree,
            undefined,
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            ),
    );
    expectedRoot.addOrReplaceChild(
        new HierarchyTreeNode(
            'DisplayContent 7654321 container2',
            'container2',
            container1Provider,
            ),
    );

    expect(root).toEqual(expectedRoot);
  });

  it('builds root with nested children correctly', () => {
    const container1Props =
        new PropertyTreeBuilder()
            .setRootId('RootWindowContainer')
            .setName('1234567 container1')
            .setIsRoot(true)
            .setChildren([
              {name: 'token', value: 1234567},
              {name: 'parentToken', value: undefined},
              {name: 'containerType', value: ContainerType.RootWindowContainer},
            ])
            .build();

    const container1Provider = new PropertiesProvider(
        container1Props,
        async () => container1Props,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );

    const container2Props =
        new PropertyTreeBuilder()
            .setRootId('DisplayContent')
            .setName('7654321 container2')
            .setIsRoot(true)
            .setChildren([
              {name: 'token', value: 7654321},
              {name: 'parentToken', value: 1234567},
              {name: 'containerType', value: ContainerType.DisplayContent},
            ])
            .build();

    const container2Provider = new PropertiesProvider(
        container2Props,
        async () => container2Props,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );

    const container3Props =
        new PropertyTreeBuilder()
            .setRootId('DisplayArea')
            .setName('4646464 container3')
            .setIsRoot(true)
            .setChildren([
              {name: 'token', value: 4646464},
              {name: 'parentToken', value: 7654321},
              {name: 'containerType', value: ContainerType.DisplayArea},
            ])
            .build();

    const container3Provider = new PropertiesProvider(
        container3Props,
        async () => container3Props,
        undefined,
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
        OperationChain.emptyChain<PropertyTreeNode>(),
    );

    const root =
        builder.setRoot(entry)
            .setChildren(
                [container1Provider, container2Provider, container3Provider])
            .build();

    const expectedRoot = new HierarchyTreeNode(
        'WindowManagerState root',
        'root',
        new PropertiesProvider(
            entryPropertiesTree,
            async () => entryPropertiesTree,
            undefined,
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            OperationChain.emptyChain<PropertyTreeNode>(),
            ),
    );
    const expectedRootLayer = new HierarchyTreeNode(
        'DisplayContent 7654321 container2',
        'container2',
        container2Provider,
    );

    const expectedNestedLayer = new HierarchyTreeNode(
        'DisplayArea 4646464 container3',
        'container3',
        container2Provider,
    );
    expectedRootLayer.addOrReplaceChild(expectedNestedLayer);
    expectedRoot.addOrReplaceChild(expectedRootLayer);

    expect(root).toEqual(expectedRoot);
  });
});

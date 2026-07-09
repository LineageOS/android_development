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

import {FixedStringFormatter} from '@trace/formatters';
import {PropertySource, PropertyTreeNode} from '@tree_node/property_tree_node';
import {makePropertyNode} from '@tree_node/testing/tree_node_test_helpers';

import {TranslateFlags} from './translate_flags';

describe('TranslateFlags', () => {
  it('handles zero flags', () => {
    checkFlagsTranslated(0x0, 'FLAG_NONE (0x0)');
  });

  it('adds single bit flag translations', () => {
    checkFlagsTranslated(0x1, 'FLAG_ONE (0x1)');
    checkFlagsTranslated(0x2, 'FLAG_TWO (0x2)');
    checkFlagsTranslated(0x40, 'FLAG_SIXTY_FOUR (0x40)');
    checkFlagsTranslated(0x80, 'FLAG_ONE_TWENTY_EIGHT (0x80)');
  });

  it('adds combined flags depending on bits set', () => {
    checkFlagsTranslated(0x43, 'FLAG_ONE | FLAG_TWO | FLAG_SIXTY_FOUR (0x43)');
  });

  it('applies custom translation function', () => {
    const flags: {[key: number]: string} = {
      0: 'FLAG_NONE',
      1: 'FLAG_ONE',
      2: 'FLAG_TWO',
    };
    const operation = new TranslateFlags(flags, (name) => name.toLowerCase());

    const propertyRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    const flagsNode = makeFlagsNode(propertyRoot.id, 0x3);
    propertyRoot.addOrReplaceChild(flagsNode);

    const expectedRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    const expectedFlags = makeFlagsNode(expectedRoot.id, 0x3);
    expectedFlags.setFormatter(new FixedStringFormatter('flag_one | flag_two (0x3)'));
    expectedRoot.addOrReplaceChild(expectedFlags);

    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  });

  it('handles no flags node', () => {
    const {operation, propertyRoot, expectedRoot} = setUpTest();
    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  });

  it('handles no translation for flags node', () => {
    const {operation, propertyRoot, expectedRoot} = setUpTest();
    const flagsNode = makeFlagsNode(propertyRoot.id, 0x100);
    propertyRoot.addOrReplaceChild(flagsNode);

    const expectedFlags = makeFlagsNode(expectedRoot.id, 0x100);
    expectedRoot.addOrReplaceChild(expectedFlags);

    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  });

  function checkFlagsTranslated(value: number, translation: string) {
    const {operation, propertyRoot, expectedRoot} = setUpTest();
    const flagsNode = makeFlagsNode(propertyRoot.id, value);
    propertyRoot.addOrReplaceChild(flagsNode);

    const expectedFlags = makeFlagsNode(expectedRoot.id, value);
    expectedFlags.setFormatter(new FixedStringFormatter(translation));
    expectedRoot.addOrReplaceChild(expectedFlags);

    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  }

  function setUpTest(): {
    operation: TranslateFlags; propertyRoot: PropertyTreeNode;
    expectedRoot: PropertyTreeNode;
  } {
    const flags: {[key: number]: string} = {
      0: 'FLAG_NONE',
      1: 'FLAG_ONE',
      2: 'FLAG_TWO',
      0x40: 'FLAG_SIXTY_FOUR',
      0x80: 'FLAG_ONE_TWENTY_EIGHT',
    };
    const operation = new TranslateFlags(flags);
    const propertyRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    const expectedRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    return {operation, propertyRoot, expectedRoot};
  }

  function makeFlagsNode(parentId: string, value: number): PropertyTreeNode {
    return makePropertyNode(parentId, 'flags', value);
  }
});

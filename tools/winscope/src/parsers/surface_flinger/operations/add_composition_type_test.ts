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

import {PerfettoHwcCompositionType} from '@compat/protobuf';
import {LayerCompositionType} from '@trace/surface_flinger/layer_composition_type';
import {PropertySource, PropertyTreeNode} from '@tree_node/property_tree_node';
import {makeCalculatedPropertyNode, makePropertyNode,} from '@tree_node/testing/tree_node_test_helpers';

import {AddCompositionType} from './add_composition_type';

describe('AddCompositionType', () => {
  let propertyRoot: PropertyTreeNode;
  let expectedRoot: PropertyTreeNode;
  let operation: AddCompositionType;

  beforeEach(() => {
    propertyRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    expectedRoot = new PropertyTreeNode(
        'test node',
        'node',
        PropertySource.PROTO,
        undefined,
    );
    operation = new AddCompositionType();
  });

  it('creates compositionType node with GPU value', () => {
    const hwcCompositionType = makePropertyNode(
        propertyRoot.id,
        'hwcCompositionType',
        PerfettoHwcCompositionType.HWC_TYPE_CLIENT,
    );
    propertyRoot.addOrReplaceChild(hwcCompositionType);

    const expectedCompositionType = makeCalculatedPropertyNode(
        expectedRoot.id,
        'compositionType',
        LayerCompositionType.GPU,
    );
    expectedRoot.addOrReplaceChild(hwcCompositionType);
    expectedRoot.addOrReplaceChild(expectedCompositionType);

    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  });

  it('creates compositionType node with GPU value for received string', () => {
    const hwcCompositionType = makePropertyNode(
        propertyRoot.id,
        'hwcCompositionType',
        'HWC_TYPE_CLIENT',
    );
    propertyRoot.addOrReplaceChild(hwcCompositionType);

    const expectedCompositionType = makeCalculatedPropertyNode(
        expectedRoot.id,
        'compositionType',
        LayerCompositionType.GPU,
    );
    expectedRoot.addOrReplaceChild(hwcCompositionType);
    expectedRoot.addOrReplaceChild(expectedCompositionType);

    operation.apply(propertyRoot);
    expect(propertyRoot).toEqual(expectedRoot);
  });

  it('creates compositionType node with HWC value for HwcCompositionType.HWC_TYPE_DEVICE',
     () => {
       const hwcCompositionType = makePropertyNode(
           propertyRoot.id,
           'hwcCompositionType',
           PerfettoHwcCompositionType.HWC_TYPE_DEVICE,
       );
       propertyRoot.addOrReplaceChild(hwcCompositionType);

       const expectedCompositionType = makeCalculatedPropertyNode(
           expectedRoot.id,
           'compositionType',
           LayerCompositionType.HWC,
       );
       expectedRoot.addOrReplaceChild(hwcCompositionType);
       expectedRoot.addOrReplaceChild(expectedCompositionType);

       operation.apply(propertyRoot);
       expect(propertyRoot).toEqual(expectedRoot);
     });

  it('creates compositionType node with HWC value for string HwcCompositionType.HWC_TYPE_DEVICE',
     () => {
       const hwcCompositionType = makePropertyNode(
           propertyRoot.id,
           'hwcCompositionType',
           'HWC_TYPE_DEVICE',
       );
       propertyRoot.addOrReplaceChild(hwcCompositionType);

       const expectedCompositionType = makeCalculatedPropertyNode(
           expectedRoot.id,
           'compositionType',
           LayerCompositionType.HWC,
       );
       expectedRoot.addOrReplaceChild(hwcCompositionType);
       expectedRoot.addOrReplaceChild(expectedCompositionType);

       operation.apply(propertyRoot);
       expect(propertyRoot).toEqual(expectedRoot);
     });

  it('creates compositionType node with HWC value for HwcCompositionType.HWC_TYPE_SOLID_COLOR',
     () => {
       const hwcCompositionType = makePropertyNode(
           propertyRoot.id,
           'hwcCompositionType',
           PerfettoHwcCompositionType.HWC_TYPE_SOLID_COLOR,
       );
       propertyRoot.addOrReplaceChild(hwcCompositionType);

       const expectedCompositionType = makeCalculatedPropertyNode(
           expectedRoot.id,
           'compositionType',
           LayerCompositionType.HWC,
       );
       expectedRoot.addOrReplaceChild(hwcCompositionType);
       expectedRoot.addOrReplaceChild(expectedCompositionType);

       operation.apply(propertyRoot);
       expect(propertyRoot).toEqual(expectedRoot);
     });

  it('creates compositionType node with HWC value for string HwcCompositionType.HWC_TYPE_SOLID_COLOR',
     () => {
       const hwcCompositionType = makePropertyNode(
           propertyRoot.id,
           'hwcCompositionType',
           'HWC_TYPE_SOLID_COLOR',
       );
       propertyRoot.addOrReplaceChild(hwcCompositionType);

       const expectedCompositionType = makeCalculatedPropertyNode(
           expectedRoot.id,
           'compositionType',
           LayerCompositionType.HWC,
       );
       expectedRoot.addOrReplaceChild(hwcCompositionType);
       expectedRoot.addOrReplaceChild(expectedCompositionType);

       operation.apply(propertyRoot);
       expect(propertyRoot).toEqual(expectedRoot);
     });

  it('does not create compositionType node if hwcCompositionType does not match checks',
     () => {
       const hwcCompositionType = makePropertyNode(
           propertyRoot.id,
           'hwcCompositionType',
           0,
       );
       propertyRoot.addOrReplaceChild(hwcCompositionType);
       expectedRoot.addOrReplaceChild(hwcCompositionType);

       operation.apply(propertyRoot);
       expect(propertyRoot).toEqual(expectedRoot);
     });
});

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
import {TestBed} from '@angular/core/testing';
import {MatTooltipModule} from '@angular/material/tooltip';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeUiHierarchyNode} from '@ui/shared/hierarchy/testing/ui_hierarchy_tree_node_test_helpers';
import {UiHierarchyTreeNode} from '@ui/shared/hierarchy/ui_hierarchy_tree_node';
import {VISIBLE_CHIP} from '@ui/shared/user_input/chip';

import {HierarchyTreeNodeDataViewComponent} from './hierarchy_tree_node_data_view_component';

describe('HierarchyTreeNodeDataViewComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let testNode: UiHierarchyTreeNode;
  let component: HierarchyTreeNodeDataViewComponent;
  let dom: DOMTestHelper<HierarchyTreeNodeDataViewComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [HierarchyTreeNodeDataViewComponent, MatTooltipModule],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(HierarchyTreeNodeDataViewComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    testNode = makeUiHierarchyNode({
      id: 1,
      name: 'test node',
    });
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows node heading if set', async () => {
    dom.setComponentInput('node', testNode);
    await dom.whenStable();
    dom.checkTextExact('1 - test node');

    const testNodeNoHeading = makeUiHierarchyNode({
      id: 2,
      name: 'test node no heading',
    });
    testNodeNoHeading.setShowHeading(false);
    dom.setComponentInput('node', testNodeNoHeading);
    await dom.whenStable();
    dom.checkTextExact('test node no heading');
  });

  it('shows display name if set, with full name on hover', async () => {
    testNode.setDisplayName('display name');
    dom.setComponentInput('node', testNode);
    await dom.whenStable();
    dom.checkTextExact('1 - display name');
    await dom.get('.display-name').checkTooltip('test node');
  });

  it('shows chips with tooltip on hover', async () => {
    testNode.addChip(VISIBLE_CHIP);
    dom.setComponentInput('node', testNode);
    await dom.whenStable();
    dom.checkText(`1 - test node`);
    const chip = dom.get('.tree-view-chip');
    chip.checkTextExact('V');
    await chip.checkTooltip(VISIBLE_CHIP.long);
  });
});

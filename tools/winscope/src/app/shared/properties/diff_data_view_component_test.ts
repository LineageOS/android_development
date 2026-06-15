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
import {TestBed} from '@angular/core/testing';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {DEFAULT_PROPERTY_FORMATTER} from '@trace/formatters';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';

import {DiffDataViewComponent} from './diff_data_view_component';

describe('DiffDataViewComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: DiffDataViewComponent;
  let dom: DOMTestHelper<DiffDataViewComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [BrowserAnimationsModule, DiffDataViewComponent],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(DiffDataViewComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders diff values parts', async () => {
    const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
            .setRootId('test node')
            .setName('property')
            .setValue(12345)
            .setFormatter(DEFAULT_PROPERTY_FORMATTER)
            .build(),
    );
    node.setDiffValueParts([
      {isOld: false, isNew: false, value: 'f1'},
      {isOld: false, isNew: true, value: 'f2'},
      {isOld: true, isNew: false, value: 'f3'},
    ]);
    dom.setComponentInput('node', node);
    await dom.whenStable();

    const diffValueParts = dom.get('.diff-value-parts');
    diffValueParts.checkTextExact('f1 | f2 | f3');
    diffValueParts.get('.unchanged-value').checkTextExact('f1');
    diffValueParts.get('.new-value').checkTextExact('f2');
    diffValueParts.get('s.old-value').checkTextExact('f3');
  });
});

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
import {DEFAULT_PROPERTY_FORMATTER, FixedStringFormatter,} from '@trace/formatters';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {DiffType} from '@ui/shared/tree/diff_type';

import {DefaultPropertyDataViewComponent} from './default_property_data_view_component';

describe('DefaultPropertyDataViewComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: DefaultPropertyDataViewComponent;
  let dom: DOMTestHelper<DefaultPropertyDataViewComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [BrowserAnimationsModule, DefaultPropertyDataViewComponent],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(DefaultPropertyDataViewComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows old value if diff modified', async () => {
    const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
            .setRootId('test node')
            .setName('property')
            .setValue(12345)
            .setFormatter(DEFAULT_PROPERTY_FORMATTER)
            .build(),
    );
    node.setDiff(DiffType.MODIFIED);
    node.setOldValue('54321');
    dom.setComponentInput('node', node);
    await dom.whenStable();
    dom.get('.new-value').checkTextExact('12345');
    dom.get('s.old-value').checkTextExact('54321');
  });

  it('adds correct css class for property value', async () => {
    await checkValueClass('number', true, 12345);
    await checkValueClass('null');
    await checkValueClass('true');
    await checkValueClass('false');
    await checkValueClass('test', false);
  });

  async function checkValueClass(
      valueClass: string,
      hasClass = true,
      value?: number,
  ) {
    const formatter = value ? DEFAULT_PROPERTY_FORMATTER :
                              new FixedStringFormatter(valueClass);
    const propertyValue = value ?? valueClass;
    const node = new PropertyTreeBuilder()
                     .setRootId('test node')
                     .setName('property')
                     .setValue(propertyValue)
                     .setFormatter(formatter)
                     .build();
    const uiNode = UiPropertyTreeNode.from(node);
    dom.setComponentInput('node', uiNode);
    await dom.whenStable();
    const valueElement = dom.get('.new-value');
    valueElement.checkTextExact(propertyValue.toString());
    ['null', 'true', 'false', 'number'].forEach((c) => {
      valueElement.checkClassName(c, c === valueClass && hasClass);
    });
  }
});

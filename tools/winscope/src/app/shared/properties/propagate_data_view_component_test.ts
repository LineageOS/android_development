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
import {MatButtonModule} from '@angular/material/button';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {HEX_FORMATTER} from '@trace/formatters';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {DiffType} from '@ui/shared/tree/diff_type';

import {PropagateDataViewComponent} from './propagate_data_view_component';

describe('PropagateDataViewComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: PropagateDataViewComponent;
  let dom: DOMTestHelper<PropagateDataViewComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            MatButtonModule,
            BrowserAnimationsModule,
            PropagateDataViewComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(PropagateDataViewComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('can emit propagatable node', async () => {
    const spy = spyOn(component.propagatePropertyClick, 'emit');
    const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
            .setRootId('test node')
            .setName('property')
            .setValue(12345)
            .setFormatter(HEX_FORMATTER)
            .build(),
    );
    node.setCanPropagate(true);
    dom.setComponentInput('node', node);
    await dom.whenStable();

    const button = dom.get('.inline button');
    button.checkTextExact('0x3039');
    await button.click();
    expect(spy).toHaveBeenCalledOnceWith(node);
  });

  it('shows old value if diff modified', async () => {
    const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
            .setRootId('test node')
            .setName('property')
            .setValue(12345)
            .setFormatter(HEX_FORMATTER)
            .build(),
    );
    node.setCanPropagate(true);
    node.setDiff(DiffType.MODIFIED);
    node.setOldValue('0x5432');
    dom.setComponentInput('node', node);
    await dom.whenStable();

    const button = dom.get('.inline button');
    button.checkTextExact('0x3039');

    const oldVal = dom.get('s.old-value');
    oldVal.checkTextExact('0x5432');
  });
});

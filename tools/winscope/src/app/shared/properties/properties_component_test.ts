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
import {ClipboardModule} from '@angular/cdk/clipboard';
import {CommonModule} from '@angular/common';
import {Component, TemplateRef, viewChild} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {CollapsibleSectionTitleComponent} from '@app/shared/collapsible_sections/collapsible_section_title_component';
import {VirtualRow, VirtualScrollViewportComponent,} from '@app/shared/scroll/virtual_scroll_viewport_component';
import {SearchBoxComponent} from '@app/shared/search_box/search_box_component';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {TreeComponent} from '@app/shared/tree/tree_component';
import {TreeNodeComponent} from '@app/shared/tree/tree_node_component';
import {UserOptionsComponent} from '@app/shared/user_options/user_options_component';
import {assertDefined} from '@common/assert';
import {FilterFlag} from '@common/filter_flag';
import {PersistentStore} from '@common/store/persistent_store';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {makeElapsedTimestamp} from '@common/time/testing/test_helpers';
import {TraceType} from '@trace_api/trace_type';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {CuratedProperties} from '@ui/shared/properties/curated_properties';
import {makeUiPropertyNode} from '@ui/shared/properties/testing/ui_property_tree_node_test_helpers';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {flattenNodesToRows} from '@ui/shared/tree/ui_tree_node_helpers';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {TimestampClickDetail} from '@ui/shared/viewers/viewer_event_details';

import {PropertiesComponent} from './properties_component';
import {PropertyTreeNodeDataViewComponent} from './property_tree_node_data_view_component';

describe('PropertiesComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: PropertiesComponent;
  let dom: DOMTestHelper<PropertiesComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            CommonModule,
            MatInputModule,
            MatFormFieldModule,
            MatButtonModule,
            MatDividerModule,
            NoopAnimationsModule,
            FormsModule,
            ReactiveFormsModule,
            MatIconModule,
            MatTooltipModule,
            ClipboardModule,
            VirtualRow,
            VirtualScrollViewportComponent,
            TreeComponent,
            PropertyTreeNodeDataViewComponent,
            TreeNodeComponent,
            PropertiesComponent,
            CollapsibleSectionTitleComponent,
            UserOptionsComponent,
            SearchBoxComponent,
            TestTemplateComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(PropertiesComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('store', new PersistentStore());
    dom.setComponentInput('userOptions', {
      showDiff: {
        name: 'Show diff',
        enabled: false,
        isUnavailable: false,
      },
    });
    dom.setComponentInput('textFilter', new TextFilter());
    dom.setComponentInput('traceType', TraceType.SURFACE_FLINGER);
    dom.setComponentInput('nodeRows', []);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('creates title', () => {
    expect(dom.find('.properties-title')).toBeDefined();
  });

  it('renders view controls', () => {
    expect(dom.find('.view-controls')).toBeDefined();
    expect(dom.find('.view-controls .user-option'))
        .toBeDefined();  // renders at least one view control option
  });

  it('renders tree in proto dump upon selected item', async () => {
    await makeAndSetTreeInput();
    const treeView = dom.get('tree-view');
    treeView.checkText('property');
  });

  it('renders placeholder text', async () => {
    dom.setComponentInput('nodeRows', []);
    dom.setComponentInput('placeholderText', 'Placeholder text');
    await dom.whenStable();
    dom.get('.placeholder-text').checkTextExact('Placeholder text');
  });

  it('handles node click', async () => {
    const uiTree = await makeAndSetTreeInput();
    const spy = spyOn(component.highlightedPropertyChange, 'emit');
    await dom.findAndClick('tree-node');
    expect(spy).toHaveBeenCalledOnceWith(uiTree.id);
  });

  it('handles change in filter', async () => {
    const spy = spyOn(component.filterChange, 'emit');
    await dom.findAndClick('.search-box button');
    await dom.findAndDispatchInput('.title-section', 'Root');
    expect(spy).toHaveBeenCalledWith(
        new TextFilter('Root', [FilterFlag.MATCH_CASE]),
    );
  });

  it('handles change in user options', () => {
    const userOptionsComponent = assertDefined(
        dom.findByDirective(UserOptionsComponent),
    );
    const spy = spyOn(component.optionsChange, 'emit');
    const options = {opt: {name: 'opt', enabled: true}};
    userOptionsComponent.userOptions.set(options);
    dom.detectChanges();
    expect(spy).toHaveBeenCalledOnceWith(options);
  });

  it('handles collapse button click', async () => {
    const spy = spyOn(component.collapseButtonClicked, 'emit');
    await dom.findAndClick('collapsible-section-title button');
    expect(spy).toHaveBeenCalled();
  });

  it('propagates timestamp click', async () => {
    await makeAndSetTreeInput();
    const dataView = assertDefined(
        dom.findByDirective(PropertyTreeNodeDataViewComponent),
    );
    const tsSpy = spyOn(component.timestampClick, 'emit');
    const tsDetail = new TimestampClickDetail(
        undefined,
        makeElapsedTimestamp(BigInt(2)),
    );
    dataView.timestampClick.emit(tsDetail);
    expect(tsSpy).toHaveBeenCalledOnceWith(tsDetail);
  });

  it('propagates property', async () => {
    await makeAndSetTreeInput();
    const dataView = assertDefined(
        dom.findByDirective(PropertyTreeNodeDataViewComponent),
    );
    const propSpy = spyOn(component.propagatePropertyClick, 'emit');
    const propDetail = makeUiPropertyNode('id', 'name', false);
    dataView.propagatePropertyClick.emit(propDetail);
    expect(propSpy).toHaveBeenCalledOnceWith(propDetail);
  });

  it('allows copy buttons in tree component', async () => {
    await makeAndSetTreeInput();
    const treeComponent = assertDefined(dom.findByDirective(TreeComponent));
    expect(treeComponent.showCopyButtons()).toBeTrue();
  });

  it('shows input template for curated properties', async () => {
    await makeAndSetTreeInput();
    const curatedProperties = jasmine.createSpyObj<CuratedProperties>(
        'curatedProperties',
        [],
        {className: 'test class'},
    );
    dom.setComponentInput('curatedProperties', curatedProperties);
    await dom.whenStable();
    expect(dom.find('.test-class-name')).toBeUndefined();
    expect(dom.find('.tree')).toBeDefined();

    const templateFixture = TestBed.createComponent(TestTemplateComponent);
    const templateComponent = templateFixture.componentInstance;
    await templateFixture.whenStable();
    const testTemplate = templateComponent.template();
    dom.setComponentInput('curatedPropertiesView', testTemplate);
    await dom.whenStable();
    expect(dom.get('.test-class-name').getText()).toBe('test class');
    expect(dom.find('.tree')).toBeUndefined();

    const textFilter = new TextFilter('test');
    dom.setComponentInput('textFilter', textFilter);
    await dom.whenStable();
    expect(dom.find('.test-class-name')).toBeUndefined();
    expect(dom.find('.tree')).toBeDefined();

    dom.setComponentInput('textFilter', new TextFilter(''));
    await dom.whenStable();
    expect(dom.get('.test-class-name').getText()).toBe('test class');
    expect(dom.find('.tree')).toBeUndefined();

    const userOptions = {
      showDiff: {
        name: 'Show diff',
        enabled: true,
        isUnavailable: false,
      },
    };
    dom.setComponentInput('userOptions', userOptions);
    await dom.whenStable();
    expect(dom.find('.test-class-name')).toBeUndefined();
    expect(dom.find('.tree')).toBeDefined();
  });

  async function makeAndSetTreeInput(): Promise<UiPropertyTreeNode> {
    const tree = new PropertyTreeBuilder()
                     .setRootId('selectedItem')
                     .setName('property')
                     .setValue(undefined)
                     .build();
    tree.setIsRoot(true);
    const uiTree = UiPropertyTreeNode.from(tree);
    dom.setComponentInput(
        'nodeRows',
        flattenNodesToRows([uiTree], false, false, ''),
    );
    await dom.whenStable();
    return uiTree;
  }
});

@Component({
  selector: 'test-component',
  template: `
    <ng-template #testTemplate let-properties="properties">
      <span class="test-class-name"> {{properties.className}} </span>
    </ng-template>
  `,
})
class TestTemplateComponent {
  template = viewChild.required<TemplateRef<unknown>>('testTemplate');
}

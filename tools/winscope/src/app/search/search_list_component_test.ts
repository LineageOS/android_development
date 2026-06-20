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

import {CdkMenuModule} from '@angular/cdk/menu';
import {Component, TemplateRef, viewChild} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {ListedSearch} from '@ui/search/ui_data';

import {SearchListComponent} from './search_list_component';

describe('SearchListComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: SearchListComponent;
  let dom: DOMTestHelper<SearchListComponent>;
  let testTemplate: TemplateRef<unknown>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            CdkMenuModule,
            SearchListComponent,
            TestTemplateComponent,
            NoopAnimationsModule,
            MatTooltipModule,
            MatIconModule,
            MatButtonModule,
          ],
        })
        .compileComponents();
    const templateFixture = TestBed.createComponent(TestTemplateComponent);
    const templateComponent = templateFixture.componentInstance;
    templateFixture.detectChanges();
    testTemplate = templateComponent.template();

    const fixture = TestBed.createComponent(SearchListComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('searches', []);
    dom.setComponentInput('listItemOptions', []);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows placeholder text if no searches', async () => {
    dom.checkTextExact('');
    const placeholderText = 'placeholder text';
    dom.setComponentInput('placeholderText', placeholderText);
    await dom.whenStable();
    dom.checkTextExact(placeholderText);
  });

  it('shows search names with tooltips', async () => {
    dom.setComponentInput('searches', [
      new ListedSearch('query1', 'name1'),
      new ListedSearch('query2', 'query2'),
    ]);
    await dom.whenStable();

    const listedSearches = dom.findAll('.listed-search');
    expect(listedSearches.length).toBe(2);

    const queryName1 = listedSearches[0].get('.listed-search-name');
    const queryName2 = listedSearches[1].get('.listed-search-name');
    queryName1.checkTextExact('name1');
    queryName2.checkTextExact('query2');

    // shows tooltip when name and query are different
    await queryName1.checkTooltip('name1: query1');

    // does not show tooltip when name and query are the same
    await queryName2.checkTooltip(undefined);

    // shows tooltip when element is overflowing
    const componentEl = dom.getHTMLElement();
    componentEl.style.maxWidth = '10px';
    await dom.markForCheckAndWaitStable();

    dom.setComponentInput('searches', [new ListedSearch('query3', 'query3')]);
    await dom.whenStable();
    const queryName3 = dom.get('.listed-search-name');
    await queryName3.checkTooltip('query3');
  });

  it('formats search dates', async () => {
    spyOn(Date, 'now').and.returnValue(1000);
    dom.setComponentInput('searches', [new ListedSearch('query1', 'name1')]);
    await dom.whenStable();
    const expectedDate = new Date(1000);
    dom.get('.listed-search-date-options')
        .checkTextExact(
            `${expectedDate.toTimeString().slice(0, 5)}\n${
                expectedDate.toLocaleDateString()}`,
        );
  });

  it('shows options and triggers callback on interaction', async () => {
    let optionClicked: ListedSearch|undefined;
    dom.setComponentInput('searches', [new ListedSearch('query1', 'name1')]);
    await dom.whenStable();
    // does not show menu button if no options
    expect(dom.find('.listed-search-options')).toBeUndefined();

    const onClickCallback = (search: ListedSearch) => (optionClicked = search);
    dom.setComponentInput('listItemOptions', [
      {name: 'option1', icon: 'test', onClickCallback},
    ]);
    await dom.whenStable();

    const option = dom.get('.listed-search-option');
    await option.checkTooltip('option1');
    await option.click();
    expect(optionClicked).toEqual(component.searches()[0]);
  });

  it('shows menu', async () => {
    dom.setComponentInput('listItemOptions', [
      {name: 'option1', icon: 'test', menu: testTemplate},
    ]);
    dom.setComponentInput('searches', [new ListedSearch('query1', 'name1')]);
    await dom.whenStable();
    const option = dom.get('.listed-search-option');
    await option.checkTooltip('option1');
    await option.click();
    const menu = dom.getInDocument('.context-menu');
    expect(menu.find('.test-menu-item')).toBeDefined();
  });

  @Component({
    selector: 'template-component',
    template: `
      <ng-template #testTemplate>
        <span class="test-menu-item"></span>
      </ng-template>
    `,
  })
  class TestTemplateComponent {
    template = viewChild.required<TemplateRef<unknown>>('testTemplate');
  }
});

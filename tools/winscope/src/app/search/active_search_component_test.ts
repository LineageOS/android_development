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

import {CommonModule, NgTemplateOutlet} from '@angular/common';
import {Component, TemplateRef, viewChild} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {FormControl, FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {Compartment} from '@codemirror/state';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';

import {ActiveSearchComponent} from './active_search_component';

describe('ActiveSearchComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const testQuery = 'select * from table';
  let component: ActiveSearchComponent;
  let dom: DOMTestHelper<ActiveSearchComponent>;
  let testTemplate: TemplateRef<unknown>;
  let saveQueryNameControl: FormControl;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        MatFormFieldModule,
        MatInputModule,
        NoopAnimationsModule,
        FormsModule,
        ReactiveFormsModule,
        MatButtonModule,
        MatIconModule,
        MatProgressSpinnerModule,
        MatTooltipModule,
        CommonModule,
        NgTemplateOutlet,
        ActiveSearchComponent,
        TestTemplateComponent,
      ],
    }).compileComponents();
    const templateFixture = TestBed.createComponent(TestTemplateComponent);
    const templateComponent = templateFixture.componentInstance;
    templateFixture.detectChanges();
    testTemplate = templateComponent.template();

    saveQueryNameControl = new FormControl();

    const fixture = TestBed.createComponent(ActiveSearchComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('saveQueryField', testTemplate);
    dom.setComponentInput('saveQueryNameControl', saveQueryNameControl);
    dom.setComponentInput('isSearchInitialized', true);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('switches theme on dark mode input change', async () => {
    const spy = spyOn(Compartment.prototype, 'reconfigure').and.callThrough();

    // Switch to dark mode
    dom.setComponentInput('isDarkMode', true);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);

    // Switch back to light mode
    dom.setComponentInput('isDarkMode', false);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('handles search via button', async () => {
    await runSearchAndCheckHandled(runSearchByQueryButton);
  });

  it('handles search via enter key + ctrl key', async () => {
    const runSearch = async () => {
      component.searchQueryControl.setValue(testQuery);
      await dom.whenStable();
      const contentEl = document.querySelector(
        '.codemirror-container .cm-content',
      ) as HTMLElement;
      contentEl.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          ctrlKey: true,
          bubbles: true,
        }),
      );
      await dom.whenStable();
    };
    await runSearchAndCheckHandled(runSearch);
  });

  it('does not handle search on enter key without ctrl key', async () => {
    const spy = spyOn(component.searchQueryClick, 'emit');
    component.searchQueryControl.setValue(testQuery);
    await dom.whenStable();
    const contentEl = document.querySelector(
      '.codemirror-container .cm-content',
    ) as HTMLElement;
    contentEl.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}),
    );
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('handles running query complete', async () => {
    await runSearchByQueryButton();
    dom.setComponentInput('canAdd', true);
    dom.setComponentInput('executedQuery', testQuery);
    await dom.whenStable();
    expect(dom.find('.running-query-message')).toBeUndefined();
    dom.get('.add-button').checkDisabled(false);
  });

  it('handles running query failure', async () => {
    await runSearchByQueryButton();
    dom.setComponentInput('canAdd', true);
    dom.setComponentInput('lastTraceFailed', true);
    await dom.whenStable();
    expect(dom.find('.running-query-message')).toBeUndefined();
    dom.get('.add-button').checkDisabled(true);
  });

  it('disables search query until initialized', async () => {
    dom.setComponentInput('isSearchInitialized', false);
    await dom.whenStable();
    component.searchQueryControl.setValue(testQuery);
    await dom.whenStable();
    getSearchQueryButton().checkDisabled(true);

    dom.setComponentInput('isSearchInitialized', true);
    await dom.whenStable();
    getSearchQueryButton().checkDisabled(false);
  });

  it('clears query - canClear set', async () => {
    expect(dom.find('.clear-button')).toBeUndefined();
    dom.setComponentInput('canClear', true);
    await dom.whenStable();
    await checkClearQueryEmitted();
  });

  it('clears query - query executed', async () => {
    dom.setComponentInput('executedQuery', testQuery);
    await dom.whenStable();
    await checkClearQueryEmitted();
  });

  it('adds query', async () => {
    expect(dom.find('.add-button')).toBeUndefined();
    dom.setComponentInput('canAdd', true);
    await dom.whenStable();
    const addButton = dom.get('.add-button');
    addButton.checkText('+ Add Query');
    addButton.checkDisabled(true);

    spyOn(component.addQueryClick, 'emit');
    dom.setComponentInput('executedQuery', testQuery);
    await dom.whenStable();
    await addButton.click();
    expect(component.addQueryClick.emit).toHaveBeenCalledTimes(1);
  });

  it('labels section', async () => {
    dom.setComponentInput('label', 'test label');
    await dom.whenStable();
    dom.get('.header').checkText('test label');
  });

  it('shows last query execution time', async () => {
    expect(dom.find('.query-execution-time')).toBeUndefined();
    dom.setComponentInput('lastQueryExecutionTime', '10 ms');
    await dom.whenStable();
    dom.get('.query-execution-time').checkText('Executed in 10 ms');
  });

  it('shows current search information and save query field', async () => {
    expect(dom.find('.current-search')).toBeUndefined();
    expect(dom.find('.test-query')).toBeUndefined();
    expect(dom.find('.test-control-value')).toBeUndefined();
    saveQueryNameControl.setValue('test name');
    dom.setComponentInput('executedQuery', 'test query');
    await dom.whenStable();

    const currentSearch = dom.get('.current-search');
    expect(currentSearch.get('.query').getText()).toBe(
      'Last executed:  test query',
    );
    expect(currentSearch.get('.test-query').getText()).toBe('test query');
    expect(currentSearch.get('.test-control-value').getText()).toBe(
      'test name',
    );
  });

  function getSearchQueryButton(): DOMTestHelper<ActiveSearchComponent> {
    return dom.get('.query-actions .search-button');
  }

  async function runSearchByQueryButton() {
    component.searchQueryControl.setValue(testQuery);
    await dom.whenStable();
    await getSearchQueryButton().click();
  }

  async function runSearchAndCheckHandled(runSearch: () => Promise<void>) {
    spyOn(component.searchQueryClick, 'emit');
    await runSearch();
    dom.setComponentInput('runningQuery', true);
    await dom.whenStable();
    expect(component.searchQueryClick.emit).toHaveBeenCalledOnceWith(testQuery);
    getSearchQueryButton().checkDisabled(true);
    const runningQueryMessage = dom.get('.running-query-message');
    runningQueryMessage.checkTextExact('timer Calculating results');
    expect(runningQueryMessage.find('mat-spinner')).toBeDefined();
  }

  async function checkClearQueryEmitted() {
    const clearButton = dom.get('.clear-button');
    spyOn(component.clearQueryClick, 'emit');
    clearButton.checkText('Clear');
    await clearButton.click();
    expect(component.clearQueryClick.emit).toHaveBeenCalledTimes(1);
  }

  @Component({
    selector: 'test-component',
    template: `
      <ng-template #testTemplate let-control="control" let-query="query">
        <span class="test-query"> {{query}} </span>
        <span class="test-control-value"> {{control.value}} </span>
      </ng-template>
    `,
  })
  class TestTemplateComponent {
    template = viewChild.required<TemplateRef<unknown>>('testTemplate');
  }
});

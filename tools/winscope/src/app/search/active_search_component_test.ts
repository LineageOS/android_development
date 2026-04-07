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
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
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
        BrowserAnimationsModule,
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
    dom.detectChanges();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('switches theme on dark mode input change', () => {
    const spy = spyOn(Compartment.prototype, 'reconfigure').and.callThrough();

    // Switch to dark mode
    dom.setComponentInput('isDarkMode', true);
    dom.detectChanges();
    expect(spy).toHaveBeenCalledTimes(1);

    // Switch back to light mode
    dom.setComponentInput('isDarkMode', false);
    dom.detectChanges();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('handles search via button', () => {
    runSearchAndCheckHandled(runSearchByQueryButton);
  });

  it('handles search via enter key + ctrl key', () => {
    const runSearch = () => {
      component.searchQueryControl.setValue(testQuery);
      dom.detectChanges();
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
    };
    runSearchAndCheckHandled(runSearch);
  });

  it('does not handle search on enter key without ctrl key', () => {
    const spy = spyOn(component.searchQueryClick, 'emit');
    component.searchQueryControl.setValue(testQuery);
    dom.detectChanges();
    const contentEl = document.querySelector(
      '.codemirror-container .cm-content',
    ) as HTMLElement;
    contentEl.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}),
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it('handles running query complete', () => {
    runSearchByQueryButton();
    dom.setComponentInput('canAdd', true);
    dom.setComponentInput('executedQuery', testQuery);
    dom.detectChanges();
    expect(dom.find('.running-query-message')).toBeUndefined();
    dom.get('.add-button').checkDisabled(false);
  });

  it('handles running query failure', () => {
    runSearchByQueryButton();
    dom.setComponentInput('canAdd', true);
    dom.setComponentInput('lastTraceFailed', true);
    dom.detectChanges();
    expect(dom.find('.running-query-message')).toBeUndefined();
    dom.get('.add-button').checkDisabled(true);
  });

  it('disables search query until initialized', () => {
    dom.setComponentInput('isSearchInitialized', false);
    dom.detectChanges();
    component.searchQueryControl.setValue(testQuery);
    dom.detectChanges();
    getSearchQueryButton().checkDisabled(true);

    dom.setComponentInput('isSearchInitialized', true);
    dom.detectChanges();
    getSearchQueryButton().checkDisabled(false);
  });

  it('clears query - canClear set', () => {
    expect(dom.find('.clear-button')).toBeUndefined();
    dom.setComponentInput('canClear', true);
    dom.detectChanges();
    checkClearQueryEmitted();
  });

  it('clears query - query executed', () => {
    dom.setComponentInput('executedQuery', testQuery);
    dom.detectChanges();
    checkClearQueryEmitted();
  });

  it('adds query', () => {
    expect(dom.find('.add-button')).toBeUndefined();
    dom.setComponentInput('canAdd', true);
    dom.detectChanges();
    const addButton = dom.get('.add-button');
    addButton.checkText('+ Add Query');
    addButton.checkDisabled(true);

    spyOn(component.addQueryClick, 'emit');
    dom.setComponentInput('executedQuery', testQuery);
    dom.detectChanges();
    addButton.click();
    expect(component.addQueryClick.emit).toHaveBeenCalledTimes(1);
  });

  it('labels section', () => {
    dom.setComponentInput('label', 'test label');
    dom.detectChanges();
    dom.get('.header').checkText('test label');
  });

  it('shows last query execution time', () => {
    expect(dom.find('.query-execution-time')).toBeUndefined();
    dom.setComponentInput('lastQueryExecutionTime', '10 ms');
    dom.detectChanges();
    dom.get('.query-execution-time').checkText('Executed in 10 ms');
  });

  it('shows current search information and save query field', async () => {
    expect(dom.find('.current-search')).toBeUndefined();
    expect(dom.find('.test-query')).toBeUndefined();
    expect(dom.find('.test-control-value')).toBeUndefined();
    saveQueryNameControl.setValue('test name');
    dom.setComponentInput('executedQuery', 'test query');
    dom.detectChanges();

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

  function runSearchByQueryButton() {
    component.searchQueryControl.setValue(testQuery);
    dom.detectChanges();
    getSearchQueryButton().click();
  }

  function runSearchAndCheckHandled(runSearch: () => void) {
    spyOn(component.searchQueryClick, 'emit');
    runSearch();
    dom.setComponentInput('runningQuery', true);
    dom.detectChanges();
    expect(component.searchQueryClick.emit).toHaveBeenCalledOnceWith(testQuery);
    getSearchQueryButton().checkDisabled(true);
    const runningQueryMessage = dom.get('.running-query-message');
    runningQueryMessage.checkTextExact('timer Calculating results');
    expect(runningQueryMessage.find('mat-spinner')).toBeDefined();
  }

  function checkClearQueryEmitted() {
    const clearButton = dom.get('.clear-button');
    spyOn(component.clearQueryClick, 'emit');
    clearButton.checkText('Clear');
    clearButton.click();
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

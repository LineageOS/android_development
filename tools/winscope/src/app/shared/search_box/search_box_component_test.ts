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
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {FilterFlag} from '@common/filter_flag';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {TextFilter} from '@ui/shared/user_input/text_filter';

import {SearchBoxComponent} from './search_box_component';

describe('SearchBoxComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: SearchBoxComponent;
  let dom: DOMTestHelper<SearchBoxComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            MatFormFieldModule,
            MatInputModule,
            FormsModule,
            MatButtonModule,
            NoopAnimationsModule,
            MatIconModule,
            MatTooltipModule,
            SearchBoxComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(SearchBoxComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('shows custom label', async () => {
    const label = dom.get('.search-box mat-label');
    label.checkTextExact('Filter');
    dom.setComponentInput('label', 'custom label');
    await dom.whenStable();
    label.checkTextExact('custom label');
  });

  it('handles change in filter', async () => {
    const spy = spyOn(component.filterChange, 'emit');
    expect(component.currentTextFilter()?.filterString).toBe('');
    expect(dom.find('.highlighted')).toBeUndefined();
    await dom.findAndDispatchInput('.search-box', 'Test');
    expect(component.currentTextFilter()?.filterString).toBe('Test');
    expect(spy).toHaveBeenCalledWith(new TextFilter('Test'));
    expect(dom.find('.highlighted')).toBeDefined();
  });

  it('handles change in flags', async () => {
    const spy = spyOn(component.filterChange, 'emit');
    const buttons = dom.findAll('.search-box button');
    expect(buttons.length).toBe(3);

    await buttons[0].click();
    expect(spy).toHaveBeenCalledWith(
        new TextFilter('', [FilterFlag.MATCH_CASE]),
    );

    await buttons[0].click();
    expect(spy).toHaveBeenCalledWith(new TextFilter());

    await buttons[2].click();
    expect(spy).toHaveBeenCalledWith(
        new TextFilter('', [FilterFlag.USE_REGEX]),
    );

    await buttons[1].click();
    expect(spy).toHaveBeenCalledWith(
        new TextFilter('', [FilterFlag.USE_REGEX, FilterFlag.MATCH_WORD]),
    );
  });

  it('shows buttons for search functionality', async () => {
    dom.setComponentInput('canSearch', true);
    await dom.whenStable();
    let buttons = dom.findAll('.field-suffix button');
    expect(buttons.length).toBe(4);

    await dom.findAndDispatchInput('.search-box', 'Test');
    buttons = dom.findAll('.field-suffix button');
    expect(buttons.length).toBe(6);

    await buttons[0].checkTooltip('Go to previous match');
    await buttons[1].checkTooltip('Go to next match');

    await buttons[5].click();
    buttons = dom.findAll('.field-suffix button');
    expect(buttons.length).toBe(4);
  });

  it('disables search nav buttons if no multiple matches', async () => {
    dom.setComponentInput('canSearch', true);
    dom.setComponentInput('multipleMatches', true);
    await dom.whenStable();
    await dom.findAndDispatchInput('.search-box', 'Test');

    const buttons = dom.findAll('.field-suffix button');
    expect(buttons.length).toBe(6);
    buttons[0].checkDisabled(false);
    buttons[1].checkDisabled(false);

    dom.setComponentInput('multipleMatches', false);
    await dom.whenStable();
    buttons[0].checkDisabled(true);
    buttons[1].checkDisabled(true);
  });

  it('emits goToPreviousMatch and goToNextMatch events', async () => {
    dom.setComponentInput('canSearch', true);
    await dom.whenStable();
    await dom.findAndDispatchInput('.search-box', 'Test');

    const prevSpy = spyOn(component.goToPreviousMatch, 'emit');
    const nextSpy = spyOn(component.goToNextMatch, 'emit');
    const buttons = dom.findAll('.field-suffix button');
    await buttons[0].click();
    expect(prevSpy).toHaveBeenCalledTimes(1);
    await buttons[1].click();
    expect(nextSpy).toHaveBeenCalledTimes(1);
  });
});

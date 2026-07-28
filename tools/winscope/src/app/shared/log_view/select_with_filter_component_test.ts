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

import {CdkAccordionModule} from '@angular/cdk/accordion';
import {
  CdkVirtualScrollViewport,
  ScrollingModule,
} from '@angular/cdk/scrolling';
import {CommonModule} from '@angular/common';
import {
  ComponentFixture,
  ComponentFixtureAutoDetect,
  TestBed,
} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {MatOptionModule, MatPseudoCheckboxModule} from '@angular/material/core';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {
  MatSelect,
  MatSelectChange,
  MatSelectModule,
} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {Timer} from '@common/time/timer';

import {SelectWithFilterComponent} from './select_with_filter_component';

describe('SelectWithFilterComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const filterInputField = '.select-filter';
  let component: SelectWithFilterComponent;
  let dom: DOMTestHelper<SelectWithFilterComponent>;
  let selectChangeSpy: jasmine.Spy;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [{provide: ComponentFixtureAutoDetect, useValue: true}],
      imports: [
        CommonModule,
        MatSelectModule,
        MatFormFieldModule,
        MatOptionModule,
        MatInputModule,
        NoopAnimationsModule,
        FormsModule,
        MatPseudoCheckboxModule,
        MatDividerModule,
        MatTooltipModule,
        ScrollingModule,
        SelectWithFilterComponent,
        CdkVirtualScrollViewport,
        MatIconModule,
        CdkAccordionModule,
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SelectWithFilterComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('options', ['0', '1', '2']);
    await dom.whenStable();
    selectChangeSpy = spyOn(component.selectChange, 'emit');
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('changes label', async () => {
    const testFilter = 'TEST FILTER';
    dom.get('mat-label').checkTextExact('Filter');
    dom.setComponentInput('label', testFilter);
    await dom.whenStable();
    dom.get('mat-label').checkTextExact(testFilter);
  });

  it('automatically focuses filter box on open', async () => {
    await dom.openMatSelect();
    const filterInput = dom.getMatSelectPanel().get('input').getHTMLElement();
    await new Timer(5000, 50).wait(
      () => document.activeElement === filterInput,
    );
    expect(document.activeElement).toBe(filterInput);
  });

  it('applies filter correctly', async () => {
    await dom.openMatSelect();

    checkOptions(getOptions(), [0, 1, 2]);

    const panel = dom.getMatSelectPanel();
    const input = await panel.findAndDispatchInput(filterInputField, '2');
    checkOptions(getOptions(), [2]);

    await input.dispatchInput('');
    checkOptions(getOptions(), [0, 1, 2]);
  });

  it('maintains selection even if filtered out', async () => {
    await dom.openMatSelect();

    let options = getOptions();
    checkOptions(options, [0, 1, 2]);

    // select '0'
    await options[0].click();
    await checkSelectValue(['0']);

    // filter options to list just '2'
    const panel = dom.getMatSelectPanel();
    const input = await panel.findAndDispatchInput(filterInputField, '2');
    options = getOptions();
    await dom.whenStable();
    checkOptions(options, [2]);

    // select '2'
    await options[0].click();
    await checkSelectValue(['2', '0'], ['0', '2']);

    // remove filter on options
    await input.dispatchInput('');
    options = getOptions();
    checkOptions(options, [0, 1, 2]);
    await checkSelectValue(['2', '0'], ['0', '2']);

    // select '1'
    await options[1].click();
    await checkSelectValue(['0', '1', '2']);
  });

  it('applies selection correctly', async () => {
    await dom.openMatSelect();
    const options = getOptions();

    await options[0].click();
    await checkSelectValue(['0']);

    await options[0].click();
    await checkSelectValue([]);
  });

  it('applies deselection from pinned selected options', async () => {
    await dom.openMatSelect();

    const options = getOptions();
    await options[0].click();
    await checkSelectValue(['0']);

    const pinnedOptions = await getPinnedOptions();
    expect(pinnedOptions.length).toBe(1);
    await pinnedOptions[0].click();
    await checkSelectValue([]);
    expect((await getPinnedOptions()).length).toBe(0);
  });

  it('resets filter on close', async () => {
    await dom.openMatSelect();

    checkOptions(getOptions(), [0, 1, 2]);

    await dom.getMatSelectPanel().findAndDispatchInput(filterInputField, 'A');
    checkOptions(getOptions(), []);

    await dom.clickBackdrop();
    await dom.whenRenderingDone();

    await dom.openMatSelect();
    checkOptions(getOptions(), [0, 1, 2]);
  });

  it('calls default select keydown handler', async () => {
    await dom.openMatSelect();
    await dom.whenRenderingDone();
    await dom.get('mat-select').keydownSpace();
    await checkSelectValue(['0']);
  });

  it('toggles all with button', async () => {
    const toggle = async () => {
      await dom.getMatSelectPanel().findAndClick('.user-option');
    };
    await checkToggleAll(toggle);
  });

  it('toggles all with CTRL+A', async () => {
    await checkToggleAll(async () => dom.keydownCtrlAToSelectPanel());
  });

  it('shows tooltip for all button', async () => {
    await dom.openMatSelect();
    await dom.whenRenderingDone();

    const button = dom.getMatSelectPanel().get('.user-option');
    await button.checkTooltip(component.allButtonTooltip);
  });

  it('does not emit second change after shift + click for adjacent options', async () => {
    await dom.openMatSelect();
    const options = getOptions();

    await options[0].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(1);

    await options[1].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);

    await options[0].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(3);

    await options[1].click();
    expect(selectChangeSpy).toHaveBeenCalledTimes(4);
  });

  it('emits second change after shift + click to toggle options in-between', async () => {
    await dom.openMatSelect();
    await dom.whenRenderingDone();
    const options = getOptions();

    await options[0].click();
    selectChangeSpy.calls.reset();

    await options[2].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);
    await checkSelectValue(['0', '2', '1'], ['0', '1', '2']);
    selectChangeSpy.calls.reset();

    await options[0].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);
    await checkSelectValue([]);
  });

  it('sets in-between options to value of clicked option, regardless of current state', async () => {
    dom.setComponentInput('options', ['0', '1', '2', '3']);
    await dom.whenStable();
    await dom.openMatSelect();
    await dom.whenRenderingDone();
    const options = getOptions();

    await options[2].click();
    await options[3].click();
    await checkSelectValue(['2', '3']);
    selectChangeSpy.calls.reset();

    await options[0].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);
    await checkSelectValue(['0', '2', '3', '1'], ['0', '1', '2', '3']);

    await options[2].click();
    await options[3].click();
    await checkSelectValue(['0', '1']);
    selectChangeSpy.calls.reset();

    await options[0].shiftAndClick();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);
    await checkSelectValue([]);
  });

  it('only toggles non-hidden options between last and current clicks', async () => {
    dom.setComponentInput('options', ['0', '1', '2', '10']);
    await dom.whenStable();
    await dom.openMatSelect();
    await dom.getMatSelectPanel().findAndDispatchInput(filterInputField, '1');

    const options = getOptions();
    await options[0].click();
    selectChangeSpy.calls.reset();

    await options[1].shiftAndClick();
    await checkSelectValue(['1', '10']);
    expect(selectChangeSpy).toHaveBeenCalledTimes(1);
  });

  it('updates select value based on component input "value"', async () => {
    dom.setComponentInput('value', ['0', '1']);
    await dom.whenStable();
    await checkSelectValue(['0', '1']);
    expect(selectChangeSpy).toHaveBeenCalledTimes(1);

    dom.setComponentInput('value', ['0']);
    await dom.whenStable();
    await checkSelectValue(['0']);
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);

    await getOptions()[2].click();
    await checkSelectValue(['0', '2']);
    expect(selectChangeSpy).toHaveBeenCalledTimes(3);

    dom.setComponentInput('value', ['1']);
    await dom.whenStable();
    await checkSelectValue(['1']);
    expect(selectChangeSpy).toHaveBeenCalledTimes(4);
  });

  it('disables select if multiple options not present', async () => {
    checkSelectDisabled(false);

    dom.setComponentInput('options', ['0']);
    await dom.whenStable();
    checkSelectDisabled(true);

    dom.setComponentInput('options', []);
    await dom.whenStable();
    checkSelectDisabled(true);

    dom.setComponentInput('options', ['0', '1']);
    await dom.whenStable();
    checkSelectDisabled(false);
  });

  it('retains all selected options when closed and reopened with virtual scroll', async () => {
    const options = Array.from({length: 100}, (_, i) => `option_${i}`);
    const allValues = ['option_0', 'option_50', 'option_99'];
    dom.setComponentInput('options', options);
    await dom.whenStable();
    dom.setComponentInput('value', allValues);
    await dom.whenStable();
    selectChangeSpy.and.callFake((event: MatSelectChange) => {
      dom.setComponentInput('value', event.value);
    });
    await dom.openMatSelect();
    expect(component.select().value).toEqual(allValues);

    await dom.clickBackdrop();
    await dom.whenRenderingDone();
    await dom.openMatSelect();
    expect(component.select().value).toEqual(allValues);

    selectChangeSpy.calls.reset();
    const renderedOptions = dom.getMatSelectPanel().findAll('.option');
    await renderedOptions[0].click();
    expect(selectChangeSpy).toHaveBeenCalledTimes(1);
    const expValues = ['option_50', 'option_99'];
    expect(selectChangeSpy.calls.mostRecent().args[0].value).toEqual(expValues);

    await renderedOptions[0].click();
    expect(selectChangeSpy).toHaveBeenCalledTimes(2);
    expect(selectChangeSpy.calls.mostRecent().args[0].value).toEqual(allValues);
  });

  function getOptions(): Array<DOMTestHelper<SelectWithFilterComponent>> {
    return Array.from(dom.getMatSelectPanel().findAll('.option'));
  }

  function checkOptions(
    options: Array<DOMTestHelper<SelectWithFilterComponent>>,
    expectedIndexes: number[],
  ) {
    expect(options.length).toBe(3);
    options.forEach((option, index) => {
      const exp = expectedIndexes[index];
      if (exp !== undefined) {
        option.checkText(`${exp}`);
        option.checkClassName('hidden-option', false);
      } else {
        option.checkClassName('hidden-option', true);
      }
    });
  }

  async function getPinnedOptions(): Promise<
    Array<DOMTestHelper<SelectWithFilterComponent>>
  > {
    const panel = dom.getMatSelectPanel();
    if (!panel.find('.accordion-item-body')) {
      await panel.find('.accordion-item-header')?.click();
    }
    return panel.findAll('.selected-options .selected-option');
  }

  async function checkSelectValue(expValues: string[], expOpts = expValues) {
    expect(selectChangeSpy).toHaveBeenCalled();
    expect(
      assertDefined(selectChangeSpy.calls.mostRecent().args[0]).value,
    ).toEqual(expValues);
    if (!dom.isMatSelectOpen()) {
      await dom.openMatSelect();
    }
    const pinnedOptions = await getPinnedOptions();
    expect(pinnedOptions.length).toEqual(expOpts.length);
    pinnedOptions.forEach((option, index) => {
      option.checkTextExact(expOpts[index]);
    });
    if (expOpts.length === 0) {
      expect(dom.find('.mat-mdc-select-placeholder')).toBeDefined();
      expect(dom.find('.trigger-value')).toBeUndefined();
    } else {
      expect(dom.find('.mat-mdc-select-placeholder')).toBeUndefined();
      dom.get('.trigger-value').checkTextExact(expValues.join(', '));
    }
  }

  async function checkToggleAll(toggle: () => Promise<void>) {
    await dom.openMatSelect();
    await dom.whenRenderingDone();

    await toggle();
    await checkSelectValue(['0', '1', '2']);

    await toggle();
    await checkSelectValue([]);

    await toggle();
    // filters out '0' and '1' while all selected
    const inputEl = await dom
      .getMatSelectPanel()
      .findAndDispatchInput(filterInputField, '2');

    await toggle();
    await checkSelectValue(['0', '1']);

    await toggle();
    await checkSelectValue(['0', '1', '2']);

    await toggle();
    // removes filter while '0' and '1' selected
    await inputEl.dispatchInput('');

    await toggle();
    await checkSelectValue(['0', '1', '2']);
  }

  function checkSelectDisabled(isDisabled: boolean) {
    expect(component.select().disabled).toBe(isDisabled);
    expect(component.disabled()).toBe(isDisabled);
  }
});

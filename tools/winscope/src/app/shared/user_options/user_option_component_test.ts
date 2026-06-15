/*
 * Copyright(C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0(the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {TraceType} from '@trace_api/trace_type';
import {VISIBLE_CHIP} from '@ui/shared/user_input/chip';

import {UserOptionComponent} from './user_option_component';

describe('UserOptionComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: UserOptionComponent;
  let dom: DOMTestHelper<UserOptionComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [UserOptionComponent, MatButtonModule, MatIconModule],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(UserOptionComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
  });

  it('can be created', () => {
    dom.setComponentInput('name', 'option 1');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.detectChanges();
    expect(component).toBeTruthy();
  });

  it('displays option with chip', () => {
    dom.setComponentInput('name', 'option with chip');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.setComponentInput('chip', VISIBLE_CHIP);
    dom.detectChanges();

    const option = dom.get('.user-option');
    option.checkText('option with chip');
    option.get('.user-option-chip').checkText('V');
    expect(option.find('.mat-icon')).toBeUndefined();
  });

  it('displays option with icon', () => {
    dom.setComponentInput('name', 'option with icon');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.setComponentInput('icon', 'visibility');
    dom.detectChanges();

    const option = dom.get('.user-option');
    option.checkText('option with icon');
    expect(option.find('.user-option-chip')).toBeUndefined();
    option.get('.mat-icon').checkTextExact('visibility');
  });

  it('displays option with tooltip', () => {
    dom.setComponentInput('name', 'option with tooltip');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.setComponentInput('tooltip', 'This is a tooltip');
    dom.detectChanges();

    const option = dom.get('.user-option');
    option.checkTooltip('This is a tooltip');
  });

  it('disables option if unavailable', () => {
    dom.setComponentInput('name', 'option 1');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.detectChanges();

    const option = dom.get('.user-option');
    option.checkDisabled(false);

    dom.setComponentInput('isUnavailable', true);
    dom.detectChanges();
    option.checkDisabled(true);
  });

  it('emits event on user option change', () => {
    dom.setComponentInput('name', 'option 1');
    dom.setComponentInput('enabled', false);
    dom.setComponentInput('isUnavailable', false);
    dom.setComponentInput('traceType', TraceType.SURFACE_FLINGER);

    const logSpy = jasmine.createSpy();
    dom.setComponentInput('logCallback', logSpy);
    dom.detectChanges();

    dom.findAndClick('.user-option');
    expect(component.enabled()).toBeTrue();
    expect(logSpy).toHaveBeenCalledTimes(1);
  });
});

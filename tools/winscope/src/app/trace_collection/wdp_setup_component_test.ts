/*
 * Copyright (C) 2025 The Android Open Source Project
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
import {CommonModule} from '@angular/common';
import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {ConnectionState} from '@trace_collection/connection_state';

import {WdpSetupComponent} from './wdp_setup_component';

describe('WdpSetupComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: WdpSetupComponent;
  let dom: DOMTestHelper<WdpSetupComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,
            CommonModule,
            MatIconModule,
            MatButtonModule,
            WdpSetupComponent,
          ],
          schemas: [],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(WdpSetupComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('state', ConnectionState.CONNECTING);
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('correct connecting message', async () => {
    await dom.whenStable();
    dom.get('.connecting-message').checkText('Connecting...');
    expect(dom.find('.retry')).toBeUndefined();
    expect(dom.find('.install')).toBeUndefined();
  });

  it('correct icon and message displays if no proxy', async () => {
    dom.setComponentInput('state', ConnectionState.NOT_FOUND);
    await dom.whenStable();
    const text = dom.get('.further-adb-info-text');
    text.checkText(
        'Failed to connect. Web Device Proxy doesn\'t seem to be running.',
    );
    text.checkText('Please check you have Web Device Proxy installed.');
    await checkRetryButton();

    const windowSpy = spyOn(window, 'open');
    await dom.findAndClick('.install');
    expect(windowSpy).toHaveBeenCalledOnceWith(
        'https://tools.google.com/dlpage/android_web_device_proxy',
        '_blank',
        undefined,
    );

    windowSpy.calls.reset();
    await dom.findAndClickByIndex('.install', 1);
    expect(windowSpy).toHaveBeenCalledOnceWith(
        'http://go/web-device-proxy#setup',
        '_blank',
        undefined,
    );
  });

  it('correct icon and message displays if unauthorized proxy', async () => {
    dom.setComponentInput('state', ConnectionState.UNAUTH);
    await dom.whenStable();
    dom.get('.adb-info')
        .checkTextExact(
            'Web Device Proxy not yet authorized. Enable popups and try again.',
        );
    dom.get('.adb-icon').checkTextExact('lock');
    await checkRetryButton();
    expect(dom.find('.install')).toBeUndefined();
  });

  async function checkRetryButton() {
    const spy = spyOn(component.retryConnection, 'emit');
    await dom.findAndClick('.retry');
    expect(spy).toHaveBeenCalled();
  }
});

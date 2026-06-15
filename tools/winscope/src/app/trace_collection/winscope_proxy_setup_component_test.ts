/*
 * Copyright (C) 2022 The Android Open Source Project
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
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DownloadRequest} from '@common/download';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {ConnectionState} from '@trace_collection/connection_state';

import {WinscopeProxySetupComponent} from './winscope_proxy_setup_component';

describe('WinscopeProxySetupComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: WinscopeProxySetupComponent;
  let dom: DOMTestHelper<WinscopeProxySetupComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,
            CommonModule,
            MatIconModule,
            MatFormFieldModule,
            MatInputModule,
            MatButtonModule,
            FormsModule,
            WinscopeProxySetupComponent,
          ],
          schemas: [],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(WinscopeProxySetupComponent);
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
  });

  it('correct icon and message displays if no proxy', async () => {
    dom.setComponentInput('state', ConnectionState.NOT_FOUND);
    await dom.whenStable();
    dom.get('.further-adb-info-text')
        .checkText('Launch the Winscope ADB Connect proxy');
  });

  it('correct icon and message displays if invalid proxy', async () => {
    dom.setComponentInput('state', ConnectionState.INVALID_VERSION);
    await dom.whenStable();
    const infoText = dom.get('.further-adb-info-text');
    infoText.checkText(
        'Your local proxy version is incompatible with Winscope.',
    );
    infoText.checkText(
        `Please update the proxy to version ${component.proxyVersion}`,
    );
    dom.get('.adb-icon').checkTextExact('update');
  });

  it('correct icon and message displays if unauthorized proxy', async () => {
    dom.setComponentInput('state', ConnectionState.UNAUTH);
    await dom.whenStable();
    dom.get('.adb-info').checkText('Proxy authorization required.');
    dom.get('.adb-icon').checkTextExact('lock');
  });

  it('download proxy button downloads proxy', async () => {
    dom.setComponentInput('state', ConnectionState.NOT_FOUND);
    const spy: DownloadRequest = jasmine.createSpy('fromUrl');
    dom.setComponentInput(
        'downloadRequest',
        (url: string, fileName: string) => {
          spy(url, fileName);
        },
    );
    await dom.whenStable();
    await dom.findAndClick('.download-proxy-btn');
    expect(spy).toHaveBeenCalledWith(
        component.downloadProxyUrl,
        'winscope_proxy.py',
    );
  });

  it('retry button emits event', async () => {
    dom.setComponentInput('state', ConnectionState.NOT_FOUND);
    await dom.whenStable();

    const spy = spyOn(component.retryConnection, 'emit');
    await dom.findAndClick('.retry');
    expect(spy).toHaveBeenCalledWith('');
  });

  it('input proxy token saved as expected', async () => {
    const spy = spyOn(component.retryConnection, 'emit');
    dom.setComponentInput('state', ConnectionState.UNAUTH);
    await dom.whenStable();

    await dom.findAndClick('.retry');
    expect(spy).not.toHaveBeenCalled();

    await dom.findAndDispatchInput('.proxy-token-input-field', '12345');
    expect(spy).not.toHaveBeenCalled();

    await dom.findAndClick('.retry');
    expect(spy).toHaveBeenCalledWith('12345');
  });

  it('emits event on enter key', async () => {
    const spy = spyOn(component.retryConnection, 'emit');
    dom.setComponentInput('state', ConnectionState.UNAUTH);
    await dom.whenStable();

    await dom.findAndDispatchInput('.proxy-token-input-field', '12345');
    expect(spy).not.toHaveBeenCalled();

    await dom.get('.proxy-token-input-field').keydownEnter();
    expect(spy).toHaveBeenCalledWith('12345');
  });
});

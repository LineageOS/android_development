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
import {ClipboardModule} from '@angular/cdk/clipboard';
import {OverlayModule} from '@angular/cdk/overlay';
import {CommonModule} from '@angular/common';
import {TestBed} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatDialogModule} from '@angular/material/dialog';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatListModule} from '@angular/material/list';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatSelectModule} from '@angular/material/select';
import {MatSnackBar, MatSnackBarModule} from '@angular/material/snack-bar';
import {MatTabsModule} from '@angular/material/tabs';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {LoadProgressComponent} from '@app/trace_loading/load_progress_component';
import {assertDefined} from '@common/assert';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {waitToBeCalled} from '@common/testing/spy_utils';
import {Timer} from '@common/time/timer';
import {WinscopeEvent} from '@messaging/winscope_event';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {TraceType} from '@trace_api/trace_type';
import {AdbConnectionType} from '@trace_collection/adb_connection_type';
import {AdbDeviceConnection, AdbDeviceState,} from '@trace_collection/adb_device_connection';
import {ConnectionState} from '@trace_collection/connection_state';
import {MockAdbDeviceConnection} from '@trace_collection/mock/mock_adb_device_connection';
import {makeProtologGroupOptions} from '@trace_collection/ui/ui_trace_configuration';
import {UiTraceTarget} from '@trace_collection/ui/ui_trace_target';
import {WdpDeviceConnection} from '@trace_collection/wdp/wdp_device_connection';
import {WdpHostConnection} from '@trace_collection/wdp/wdp_host_connection';
import {WinscopeProxyDeviceConnection} from '@trace_collection/winscope_proxy/winscope_proxy_device_connection';
import {WinscopeProxyHostConnection} from '@trace_collection/winscope_proxy/winscope_proxy_host_connection';
import {AppRefreshDumpsRequest} from '@ui/shared/events/app_events';
import {NoTraceTargetsSelectedEvent} from '@ui/shared/events/misc_events';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {makeWarningProxyTraceTimeout} from '@ui/trace_loading/warnings';
import {Subject} from 'rxjs';

import {CollectTracesComponent} from './collect_traces_component';
import {TraceConfigComponent} from './trace_config_component';
import {WarningDialogComponent} from '@app/shared/dialog/warning_dialog_component';
import {WdpSetupComponent} from './wdp_setup_component';
import {WinscopeProxySetupComponent} from './winscope_proxy_setup_component';

describe('CollectTracesComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: CollectTracesComponent;
  let dom: DOMTestHelper<CollectTracesComponent>;
  let mockDevice: MockAdbDeviceConnection;
  let mockDeviceWatch: MockAdbDeviceConnection;
  let storage: InMemoryStorage;
  const testFile = new File([], 'test_file');

  beforeAll(() => {
    spyOn(WdpHostConnection.prototype, 'requestDevices');
    spyOn(WinscopeProxyHostConnection.prototype, 'requestDevices');
  });

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,   CommonModule,
            MatIconModule,          MatCardModule,
            MatListModule,          MatButtonModule,
            MatDividerModule,       MatProgressBarModule,
            MatSnackBarModule,      MatDialogModule,
            MatCheckboxModule,      FormsModule,
            MatTabsModule,          MatSelectModule,
            MatFormFieldModule,     MatInputModule,
            ClipboardModule,        OverlayModule,
            CollectTracesComponent, WinscopeProxySetupComponent,
            WdpSetupComponent,      TraceConfigComponent,
            LoadProgressComponent,  WarningDialogComponent,
          ],
          providers: [MatSnackBar],
          schemas: [],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(CollectTracesComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    storage = new InMemoryStorage();
    storage.add('adbConnectionType', AdbConnectionType.MOCK);
    dom.setComponentInput('store', storage);
    await dom.whenStable();
    mockDevice = new MockAdbDeviceConnection(
        '35562',
        'Pixel 6',
        AdbDeviceState.AVAILABLE,
        component,
    );
    mockDeviceWatch = new MockAdbDeviceConnection(
        '75432',
        'Pixel Watch',
        AdbDeviceState.AVAILABLE,
        component,
    );
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('respects the disabled input and shows a tooltip', async () => {
    dom.setComponentInput('disabled', true);
    dom.setComponentInput('disabledTooltip', 'Trace collection is disabled.');
    await dom.whenStable();

    const card = dom.get('.collect-card');
    expect(
        card.getHTMLElement().classList.contains('disabled-by-connection'),
        )
        .toBeTrue();

    const overlay = dom.get('.disabled-overlay');
    expect(overlay).toBeDefined();
    await overlay.checkTooltip('Trace collection is disabled.');
  });

  it('renders the expected card title', () => {
    const title = dom.get('.title');
    title.checkText('Collect Traces');
  });

  it('defaults to overriding host', () => {
    expect(component.controller?.getConnectionType())
        .toEqual(
            AdbConnectionType.MOCK,
        );
  });

  it('refreshes connection', async () => {
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'restartConnection');
    await dom.findAndClick('.refresh-connection');
    expect(spy).toHaveBeenCalled();
  });

  it('displays no connected devices', () => {
    setSpyWithDevices([]);
    const el = dom.get('.devices-connecting');
    el.checkText('No devices detected');
  });

  it('displays connected authorized devices', () => {
    setSpyWithDevices([mockDevice]);
    const el = dom.get('.devices-connecting');
    el.checkText('Pixel 6');
    el.checkText('smartphone');
  });

  it('displays connected unauthorized devices', () => {
    setSpyWithDevices([
      new MockAdbDeviceConnection(
          '35562',
          '',
          AdbDeviceState.UNAUTHORIZED,
          component,
          ),
    ]);
    const el = dom.get('.devices-connecting');
    el.checkText('unauthorized');
    el.checkText('screen_lock_portrait');
  });

  it('detects changes in devices', async () => {
    const spy = setSpyWithDevices([]);
    const el = dom.get('.devices-connecting');
    el.checkText('No devices detected');

    spy.and.returnValue([mockDevice]);
    component.onDevicesChange([mockDevice]);
    el.checkText('Select a device: smartphone Pixel 6 (35562)');
  });

  it('displays connected devices again if selected device no longer present',
     async () => {
       const spy = setSpyWithDevices([mockDevice]);
       await clickAvailableDevice();

       spy.and.returnValue([mockDeviceWatch]);
       component.onDevicesChange([mockDeviceWatch]);
       await dom.whenStable();
       const el = dom.get('.devices-connecting');
       el.checkText('Select a device: smartphone Pixel Watch (75432)');
     });

  it('auto selects last device', async () => {
    const spy = setSpyWithDevices([mockDevice]);
    await clickAvailableDevice();
    let configSection = dom.get('.trace-collection-config');
    configSection.checkText('Pixel 6');

    spy.and.returnValue([mockDeviceWatch]);
    component.onDevicesChange([mockDeviceWatch]);
    await dom.whenStable();

    const el = dom.get('.devices-connecting');
    el.checkText('Select a device: smartphone Pixel Watch (75432)');
    expect(dom.find('.trace-collection-config')).toBeUndefined();

    spy.and.returnValue([mockDevice]);
    component.onDevicesChange([mockDevice]);
    await dom.whenStable();
    configSection = dom.get('.trace-collection-config');
    configSection.checkText('Pixel 6');
  });

  it('displays trace collection config elements', async () => {
    await goToConfigSection();

    const el = dom.get('.trace-collection-config');
    el.checkText('smartphone');
    el.checkText('Pixel 6');
    el.checkText('35562');

    const traceSection = dom.get('.trace-section');
    traceSection.get('trace-config').checkText('Trace targets');
    traceSection.get('.start-btn').checkText('Start trace');

    await changeConfigTab(1);
    const dumpSection = dom.get('.dump-section');
    dumpSection.get('trace-config').checkText('Dump targets');
    dumpSection.get('.dump-btn').checkText('Dump state');
  });

  it('updates config on change in trace config component', async () => {
    await goToConfigSection();
    await clickCheckboxAndCheckTraceConfig(
        UiTraceTarget.WINDOW_MANAGER_TRACE,
        false,
    );
    await changeConfigTab(1);
    await clickCheckboxAndCheckTraceConfig(
        UiTraceTarget.WINDOW_MANAGER_DUMP,
        true,
    );
  });

  it('start trace button works as expected', async () => {
    await goToConfigSection();
    const spy = spyOn(assertDefined(component.controller), 'startTrace');
    await clickStartTraceButton();
    expect(spy).toHaveBeenCalled();
  });

  it('emits event if no trace targets selected', async () => {
    await goToConfigSection();
    let lastEvent: WinscopeEvent|undefined;
    component.setEmitEvent(async (event: WinscopeEvent) => {
      lastEvent = event;
    });

    Object.values(component.traceConfig())
        .forEach(
            (c) => (c.config.enabled = false),
        );
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'startTrace');
    await clickStartTraceButton();

    expect(lastEvent).toEqual(new NoTraceTargetsSelectedEvent());
    expect(spy).not.toHaveBeenCalled();
  });

  it('dump state button works as expected', async () => {
    await goToConfigSection();
    await changeConfigTab(1);
    const filesSpy = spyOn(component.filesCollected, 'emit');
    const controller = assertDefined(component.controller);
    const dumpSpy = spyOn(controller, 'dumpState');
    spyOn(controller, 'fetchLastSessionData')
        .and.returnValue(
            Promise.resolve([testFile]),
        );

    await clickDumpStateButton();
    expect(dumpSpy).toHaveBeenCalledOnceWith(mockDevice, [
      {target: UiTraceTarget.WINDOW_MANAGER_DUMP, config: []},
      {target: UiTraceTarget.SURFACE_FLINGER_DUMP, config: []},
      {
        target: UiTraceTarget.SCREENSHOT,
        config: [{key: 'displays', value: []}],
      },
    ]);
    expect(filesSpy).toHaveBeenCalledOnceWith({
      requested: [
        {name: 'Window Manager', types: [TraceType.WINDOW_MANAGER]},
        {name: 'Surface Flinger', types: [TraceType.SURFACE_FLINGER]},
        {name: 'Screenshot', types: [TraceType.SCREENSHOT]},
      ],
      collected: [testFile],
    });
  });

  it('emits event if no dump targets selected', async () => {
    await goToConfigSection();
    await changeConfigTab(1);
    let lastEvent: WinscopeEvent|undefined;
    component.setEmitEvent(async (event: WinscopeEvent) => {
      lastEvent = event;
    });

    Object.values(component.dumpConfig())
        .forEach(
            (c) => (c.config.enabled = false),
        );
    const filesSpy = spyOn(component.filesCollected, 'emit');
    await clickDumpStateButton();

    expect(lastEvent).toEqual(new NoTraceTargetsSelectedEvent());
    expect(filesSpy).not.toHaveBeenCalled();
  });

  it('does not collect files if dumping fails', async () => {
    await goToConfigSection();
    await changeConfigTab(1);
    const filesSpy = spyOn(component.filesCollected, 'emit');
    const controller = assertDefined(component.controller);
    spyOn(controller, 'dumpState').and.callFake(async () => {
      component.state.set(ConnectionState.ERROR);
    });
    await clickDumpStateButton();
    expect(filesSpy).not.toHaveBeenCalled();
  });

  it('change device button works as expected', async () => {
    await goToConfigSection();
    expect(component.selectedDeviceName()).toBeDefined();

    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'restartConnection');
    await dom.findAndClick('.change-btn');
    expect(spy).toHaveBeenCalled();
  });

  it('fetch existing traces button emits files and restarts host if no files found',
     async () => {
       const controller = assertDefined(component.controller);
       spyOn(controller, 'fetchLastSessionData')
           .and.returnValue(
               Promise.resolve([]),
           );
       const emitSpy = spyOn(component.filesCollected, 'emit');
       const restartSpy = spyOn(controller, 'restartConnection');
       await goToConfigSection();

       await dom.findAndClick('.fetch-btn');
       expect(emitSpy).toHaveBeenCalledOnceWith({
         requested: [],
         collected: [],
       });
       expect(restartSpy).toHaveBeenCalledTimes(1);
     });

  it('fetch existing traces button emits files and does not restart host if files found',
     async () => {
       const controller = assertDefined(component.controller);
       spyOn(controller, 'fetchLastSessionData')
           .and.returnValue(
               Promise.resolve([testFile]),
           );
       const emitSpy = spyOn(component.filesCollected, 'emit');
       const restartSpy = spyOn(controller, 'restartConnection');
       await goToConfigSection();

       await dom.findAndClick('.fetch-btn');
       expect(emitSpy).toHaveBeenCalledWith({
         requested: [],
         collected: [testFile],
       });
       expect(restartSpy).not.toHaveBeenCalled();
     });

  it('displays unknown error message', async () => {
    component.state.set(ConnectionState.ERROR);
    await dom.whenStable();

    const testErrorMessage = 'bad things are happening';
    component.errorText.set(testErrorMessage);
    await dom.whenStable();

    const el = dom.get('.unknown-error');
    el.checkText('Error:');
    el.checkText(testErrorMessage);

    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'restartConnection');
    await dom.findAndClick('.retry-btn');
    expect(spy).toHaveBeenCalled();
  });

  it('displays starting trace elements', async () => {
    await goToConfigSection();
    await component.onConnectionStateChange(ConnectionState.STARTING_TRACE);
    await dom.whenStable();
    checkTracingProgress('Starting trace...', true);
  });

  it('displays tracing elements and ends trace correctly', async () => {
    await goToConfigSection();
    await component.onConnectionStateChange(ConnectionState.TRACING);
    await dom.whenStable();
    checkTracingProgress('Tracing...', false);

    const controller = assertDefined(component.controller);
    const endSpy = spyOn(controller, 'endTrace').and.callFake(async () => {
      await component.onConnectionStateChange(ConnectionState.ENDING_TRACE);
    });
    const fetchSpy = spyOn(controller, 'fetchLastSessionData')
                         .and.returnValue(
                             Promise.resolve([]),
                         );
    await dom.findAndClick('.end-btn button');
    expect(endSpy).toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalled();
  });

  it('displays ending trace elements', async () => {
    await goToConfigSection();
    await component.onConnectionStateChange(ConnectionState.ENDING_TRACE);
    await dom.whenStable();
    checkTracingProgress('Ending trace...', true);
  });

  it('displays dumping state elements', async () => {
    await goToConfigSection();
    await changeConfigTab(1);
    await component.onConnectionStateChange(ConnectionState.DUMPING_STATE);
    await dom.whenStable();
    const progress = dom.get('.dumping-state');
    expect(progress.find('.end-btn button')).toBeUndefined();
  });

  it('displays loading data elements', async () => {
    await goToConfigSection();
    await component.onConnectionStateChange(ConnectionState.LOADING_DATA);
    await dom.whenStable();
    checkTracingProgress('Fetching...');
  });

  it('starts traces after IME warning dialog', async () => {
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'startTrace');
    await goToConfigSection();
    const dialog = await openAndReturnDialog();
    await dialog.clickLastAndWaitStable('.warning-action-buttons button');
    expect(spy).toHaveBeenCalled();
  });

  it('goes back to edit config display after IME warning dialog', async () => {
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'startTrace');
    await goToConfigSection();
    const dialog = await openAndReturnDialog();
    await dialog.findAndClick('.warning-action-buttons button');
    expect(spy).not.toHaveBeenCalled();
    expect(dom.find('trace-config')).toBeDefined();
  });

  it('does not show IME warning dialog again in same controller if user selects "Do not show again"',
     async () => {
       const controller = assertDefined(component.controller);
       const spy = spyOn(controller, 'startTrace');
       await goToConfigSection();
       const dialog = await openAndReturnDialog();

       const option = dialog.get('.warning-action-boxes mat-checkbox input');
       option.getHTMLElement<HTMLInputElement>().checked = true;
       await option.click();

       await dialog.findAndClick('.warning-action-buttons button');
       expect(spy).not.toHaveBeenCalled();
       expect(dom.find('trace-config')).toBeDefined();

       await clickStartTraceButton();
       expect(spy).toHaveBeenCalled();
       expect(dom.findInDocument('warning-dialog')).toBeUndefined();
     });

  it('handles successful external operations', async () => {
    await goToConfigSection();
    component.onProgressUpdate('test operation', 0);
    await dom.whenStable();
    checkTracingProgress('test operation');
    component.onOperationFinished(true);
    expect(dom.find('.tracing-progress')).toBeUndefined();
    expect(dom.find('.trace-collection-config')).toBeDefined();
  });

  it('restarts host on unsuccessful external operation', async () => {
    await goToConfigSection();
    component.onProgressUpdate('test operation', 0);
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'restartConnection');
    component.onOperationFinished(false);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('refreshes dumps', async () => {
    await goToConfigSection();
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'dumpState');
    component.refreshDumps.set(true);
    await component.onConnectionStateChange(ConnectionState.CONNECTING);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledOnceWith(mockDevice, [
      {target: UiTraceTarget.WINDOW_MANAGER_DUMP, config: []},
      {target: UiTraceTarget.SURFACE_FLINGER_DUMP, config: []},
      {
        target: UiTraceTarget.SCREENSHOT,
        config: [{key: 'displays', value: []}],
      },
    ]);
  });

  it('does not refresh dumps if no device selected', async () => {
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'dumpState');
    component.refreshDumps.set(true);
    await component.onConnectionStateChange(ConnectionState.CONNECTING);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('refreshes dumps using stored dump config', async () => {
    await goToConfigSection();
    await dom.whenStable();
    await changeConfigTab(1);
    await clickCheckboxAndCheckTraceConfig(
        UiTraceTarget.WINDOW_MANAGER_DUMP,
        true,
    );

    const newFixture = TestBed.createComponent(CollectTracesComponent);
    const newComponent = newFixture.componentInstance;
    const newDom = new DOMTestHelper(newFixture, newFixture.nativeElement);
    newDom.setComponentInput('store', storage);
    await newDom.whenStable();
    const controller = assertDefined(newComponent.controller);
    const spy = spyOn(controller, 'dumpState');
    await newComponent.onWinscopeEvent(new AppRefreshDumpsRequest());
    await newDom.whenStable();

    await newComponent.onConnectionStateChange(ConnectionState.CONNECTING);
    await newDom.whenStable();
    const newDevice = new MockAdbDeviceConnection(
        '35562',
        'Pixel 6',
        AdbDeviceState.AVAILABLE,
        newComponent,
    );
    expect(spy).toHaveBeenCalledOnceWith(newDevice, [
      {target: UiTraceTarget.SURFACE_FLINGER_DUMP, config: []},
      {
        target: UiTraceTarget.SCREENSHOT,
        config: [{key: 'displays', value: []}],
      },
    ]);
  });

  it('update available traces from host', () => {
    const config = component.traceConfig();
    expect(config[UiTraceTarget.WAYLAND]?.available).toBeFalse();
    component.onAvailableTracesChange([UiTraceTarget.WAYLAND], []);
    expect(config[UiTraceTarget.WAYLAND]?.available).toBeTrue();
    component.onAvailableTracesChange([], [UiTraceTarget.WAYLAND]);
    expect(config[UiTraceTarget.WAYLAND]?.available).toBeFalse();
  });

  it('sets error state onError', async () => {
    const msg = 'test error message';
    await component.onError(msg);
    expect(component.state()).toEqual(ConnectionState.ERROR);
    expect(component.errorText()).toEqual(msg);
  });

  it('ends trace if trace times out', async () => {
    await goToConfigSection();
    const userNotifierChecker = new UserNotifierChecker();
    const spy = spyOn(component, 'endTrace').and.callThrough();
    await component.onConnectionStateChange(ConnectionState.TRACE_TIMEOUT);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);
    userNotifierChecker.expectAdded([makeWarningProxyTraceTimeout()]);
  });

  it('updates options in media based config on devices change from host',
     async () => {
       await checkMediaBasedConfigUpdates(false);
     });

  it('updates multiple selection in screen recording config on devices change from host',
     async () => {
       await checkMediaBasedConfigUpdates(true);
     });

  it('updates options in protolog config on devices change from host',
     async () => {
       const groups = ['group1', 'group2'];

       checkProtologConfig([]);
       const device1 = new MockAdbDeviceConnection(
           '35562',
           'Pixel 6',
           AdbDeviceState.AVAILABLE,
           component,
           undefined,
           undefined,
           groups,
       );
       // does not update if no selected device
       component.onDevicesChange([device1]);
       await dom.whenStable();
       checkProtologConfig([]);

       await goToConfigSection();
       // does not update if selected device not in new devices
       const device2 = new MockAdbDeviceConnection(
           '99',
           'Pixel 6',
           AdbDeviceState.AVAILABLE,
           component,
           undefined,
           undefined,
           groups,
       );
       component.onDevicesChange([device2]);
       await dom.whenStable();
       checkProtologConfig([]);

       component.onDevicesChange([device1]);
       await dom.whenStable();
       checkProtologConfig(groups);
     });

  it('changes host type on mat tab change', async () => {
    let resolveConnectionChange: () => void;
    let promise = new Promise<void>((resolve) => {
      resolveConnectionChange = resolve;
    });
    const spy = spyOn(Timer.prototype, 'sleepMs').and.returnValue(promise);
    const checks = async () => {
      expect(dom.find('.changing-connection-progress')).toBeDefined();
      expect(dom.find('wdp-setup')).toBeUndefined();
      expect(dom.find('winscope-proxy-setup')).toBeUndefined();
      resolveConnectionChange();
      await dom.whenStable();
      expect(dom.find('.changing-connection-progress')).toBeUndefined();
    };

    await changeConnection(1);
    await waitToBeCalled(spy, 1, checks);
    expect(component.controller?.getConnectionType())
        .toEqual(
            AdbConnectionType.WINSCOPE_PROXY,
        );
    expect(dom.find('winscope-proxy-setup')).toBeDefined();
    expect(dom.find('wdp-setup')).toBeUndefined();
    promise = new Promise<void>((resolve) => {
      resolveConnectionChange = resolve;
    });
    spy.and.returnValue(promise);
    await changeConnection(0);
    await waitToBeCalled(spy, 2, checks);
    expect(spy.calls.count()).toBe(2);
    expect(component.controller?.getConnectionType())
        .toEqual(
            AdbConnectionType.WDP,
        );
    expect(dom.find('winscope-proxy-setup')).toBeUndefined();
    expect(dom.find('wdp-setup')).toBeDefined();
  });

  it('changes host type by default if in store', async () => {
    await changeConnection(1);
    const newFixture = TestBed.createComponent(CollectTracesComponent);
    const newDom = new DOMTestHelper(newFixture, newFixture.nativeElement);
    newDom.setComponentInput('store', storage);
    await newDom.whenStable();
    const newComponent = newFixture.componentInstance;
    expect(newComponent.controller?.getConnectionType())
        .toEqual(
            AdbConnectionType.WINSCOPE_PROXY,
        );
  });

  it('cancels device requests', async () => {
    const controller = assertDefined(component.controller);
    const spy = spyOn(controller, 'cancelDeviceRequests');
    await component.onConnectionStateChange(ConnectionState.CONNECTING);
    expect(spy).not.toHaveBeenCalled();

    const cancelStates = [
      ConnectionState.ERROR,
      ConnectionState.NOT_FOUND,
      ConnectionState.INVALID_VERSION,
      ConnectionState.UNAUTH,
      ConnectionState.STARTING_TRACE,
      ConnectionState.TRACING,
      ConnectionState.ENDING_TRACE,
      ConnectionState.DUMPING_STATE,
      ConnectionState.LOADING_DATA,
    ];
    for (const [index, state] of cancelStates.entries()) {
      await component.onConnectionStateChange(state);
      expect(spy).toHaveBeenCalledTimes(index + 1);
    }
  });

  it('responds to external progress updates', async () => {
    await goToConfigSection();
    const progressSubject = new Subject<ProgressUpdate>();
    component.setProgressObservable(progressSubject);
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();

    progressSubject.next({message: 'Test update', percentage: 50});
    await dom.whenStable();
    dom.get('load-progress').checkTextExact('Test update');
    progressSubject.next({message: '', percentage: 100, success: true});
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();

    component.setProgressObservable(undefined);
    await dom.whenStable();
    progressSubject.next({message: 'Test update', percentage: 50});
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();
  });

  describe('WinscopeProxyHostConnection', async () => {
    beforeEach(async () => {
      storage.add('adbConnectionType', AdbConnectionType.WINSCOPE_PROXY);
      dom.destroy();
      const fixture = TestBed.createComponent(CollectTracesComponent);
      component = fixture.componentInstance;
      dom = new DOMTestHelper(fixture, fixture.nativeElement);
      dom.setComponentInput('store', storage);
      await dom.whenStable();
      await dom.whenRenderingDone();
      component.state.set(ConnectionState.UNAUTH);
      await dom.whenStable();
    });

    it('displays proxy element if not adb success', () => {
      expect(dom.find('winscope-proxy-setup')).toBeTruthy();
    });

    it('adds security token and restarts host', async () => {
      const controller = assertDefined(component.controller);
      const securityTokenSpy = spyOn(controller, 'setSecurityToken');
      const restartSpy = spyOn(controller, 'restartConnection');
      await dom.findAndDispatchInput('.proxy-token-input-field', '12345');
      await dom.findAndClick('.retry');
      expect(securityTokenSpy).toHaveBeenCalledOnceWith('12345');
      expect(restartSpy).toHaveBeenCalledTimes(1);
    });

    it('does not show authorize device button', async () => {
      const device = new WinscopeProxyDeviceConnection('35562', component, []);
      setSpyWithDevices([device]);
      const stateSpy = spyOn(device, 'getState')
                           .and.returnValue(
                               AdbDeviceState.OFFLINE,
                           );
      component.onDevicesChange([device]);
      expect(dom.find('.authorize-btn')).toBeUndefined();

      stateSpy.and.returnValue(AdbDeviceState.AVAILABLE);
      component.onDevicesChange([device]);
      expect(dom.find('.authorize-btn')).toBeUndefined();

      stateSpy.and.returnValue(AdbDeviceState.UNAUTHORIZED);
      component.onDevicesChange([device]);
      expect(dom.find('.authorize-btn')).toBeUndefined();
    });
  });

  describe('WdpHostConnection', () => {
    beforeEach(async () => {
      dom.destroy();
      storage.clear('adbConnectionType');
      const fixture = TestBed.createComponent(CollectTracesComponent);
      component = fixture.componentInstance;
      dom = new DOMTestHelper(fixture, fixture.nativeElement);
      dom.setComponentInput('store', storage);
      await dom.whenStable();
      component.state.set(ConnectionState.UNAUTH);
      await dom.whenStable();
    });

    it('defaults to wdp host', () => {
      expect(component.controller?.getConnectionType())
          .toEqual(
              AdbConnectionType.WDP,
          );
    });

    it('displays proxy element if not adb success', () => {
      expect(dom.find('wdp-setup')).toBeTruthy();
    });

    it('restarts host', async () => {
      const controller = assertDefined(component.controller);
      const securityTokenSpy = spyOn(controller, 'setSecurityToken');
      const restartSpy = spyOn(controller, 'restartConnection');

      await dom.findAndClick('wdp-setup .retry');
      expect(securityTokenSpy).not.toHaveBeenCalled();
      expect(restartSpy).toHaveBeenCalledTimes(1);
    });

    it('tries to authorize device on list item click', async () => {
      const device = new WdpDeviceConnection('35562', component);
      const authorizeSpy = spyOn(device, 'tryAuthorize');
      setSpyWithDevices([device]);

      const stateSpy = spyOn(device, 'getState')
                           .and.returnValue(
                               AdbDeviceState.OFFLINE,
                           );
      await dom.whenStable();
      await dom.findAndClick('.available-device');
      expect(authorizeSpy).not.toHaveBeenCalled();

      stateSpy.and.returnValue(AdbDeviceState.UNAUTHORIZED);
      await dom.whenStable();
      await dom.findAndClick('.available-device');
      expect(authorizeSpy).toHaveBeenCalledTimes(1);

      stateSpy.and.returnValue(AdbDeviceState.AVAILABLE);
      await dom.whenStable();
      await dom.findAndClick('.available-device');
      expect(authorizeSpy).toHaveBeenCalledTimes(1);
    });

    it('tries to authorize device on authorize button click', async () => {
      const device = new WdpDeviceConnection('35562', component);
      const authorizeSpy = spyOn(device, 'tryAuthorize');
      setSpyWithDevices([device]);

      const stateSpy = spyOn(device, 'getState')
                           .and.returnValue(
                               AdbDeviceState.OFFLINE,
                           );
      component.onDevicesChange([device]);
      expect(dom.find('.authorize-btn')).toBeUndefined();

      stateSpy.and.returnValue(AdbDeviceState.UNAUTHORIZED);
      component.onDevicesChange([device]);
      await dom.findAndClick('.authorize-btn');
      expect(authorizeSpy).toHaveBeenCalledTimes(1);

      stateSpy.and.returnValue(AdbDeviceState.AVAILABLE);
      component.onDevicesChange([device]);
      expect(dom.find('.authorize-btn')).toBeUndefined();
    });
  });

  function setSpyWithDevices(
      devices: AdbDeviceConnection[],
      c = component,
      ): jasmine.Spy {
    const controller = assertDefined(c.controller);
    c.state.set(ConnectionState.IDLE);
    const spy = spyOn(controller, 'getDevices').and.returnValue(devices);
    c.onDevicesChange(devices);
    return spy;
  }

  async function goToConfigSection() {
    setSpyWithDevices([mockDevice], component);
    await clickAvailableDevice();
  }

  async function clickAvailableDevice() {
    await dom.findAndClick('.available-device');
  }

  async function clickCheckboxAndCheckTraceConfig(
      key: UiTraceTarget,
      isDump: boolean,
  ) {
    expect(
        isDump ? component.dumpConfig()[key].config.enabled :
                 component.traceConfig()[key].config.enabled,
        )
        .toBeTrue();

    const checkboxSection = dom.get(
        isDump ? '.dump-section' : '.trace-section',
    );
    const boxes = Array.from(checkboxSection.findAll('.trace-checkbox'));

    const expectedName = isDump ? component.dumpConfig()[key].name :
                                  component.traceConfig()[key].name;
    const traceBox = assertDefined(
        boxes.find((box) => box.getText()?.includes(expectedName)),
    );
    await traceBox.findAndClick('input');
    expect(
        isDump ? component.dumpConfig()[key].config.enabled :
                 component.traceConfig()[key].config.enabled,
        )
        .toBeFalse();
  }

  function updateTraceConfigToInvalidIMEFrameMapping() {
    const config = component.traceConfig();
    config[UiTraceTarget.IME].config.enabled = true;
    config[UiTraceTarget.SURFACE_FLINGER_TRACE].config.enabled = false;
  }

  async function clickStartTraceButton() {
    await dom.findAndClick('.start-btn button');
  }

  function checkTracingProgress(message: string, endButtonDisabled?: boolean) {
    const el = dom.get('.tracing-progress');
    const progress = el.get('load-progress');
    progress.checkText(message);
    const endButton = el.find('.end-btn button');
    if (endButtonDisabled === undefined) {
      expect(endButton).toBeUndefined();
    } else {
      progress.checkInnerHTML('cable');
      assertDefined(endButton).checkDisabled(endButtonDisabled);
    }
  }

  async function clickDumpStateButton() {
    await dom.findAndClick('.dump-btn button');
  }

  async function openAndReturnDialog():
      Promise<DOMTestHelper<CollectTracesComponent>> {
    updateTraceConfigToInvalidIMEFrameMapping();
    await clickStartTraceButton();
    const dialog = dom.getInDocument('warning-dialog');
    dialog.checkText('Cannot build frame mapping for IME with selected traces');
    return dialog;
  }

  async function checkMediaBasedConfigUpdates(
      multiDisplayScreenRecording: boolean,
  ) {
    checkMediaBasedConfig([], false);

    const device1 = new MockAdbDeviceConnection(
        '35562',
        'Pixel 6',
        AdbDeviceState.AVAILABLE,
        component,
        ['12345 Extra Info'],
        multiDisplayScreenRecording,
    );
    // does not update if no selected device
    component.onDevicesChange([device1]);
    await dom.whenStable();
    checkMediaBasedConfig([], false);

    await goToConfigSection();

    // does not update if selected device not in new devices
    const device2 = new MockAdbDeviceConnection(
        '99',
        'Pixel 6',
        AdbDeviceState.AVAILABLE,
        component,
        ['12345 Extra Info'],
        multiDisplayScreenRecording,
    );
    component.onDevicesChange([device2]);
    await dom.whenStable();
    checkMediaBasedConfig([], false);

    component.onDevicesChange([device1]);
    await dom.whenStable();
    checkMediaBasedConfig(['12345 Extra Info'], multiDisplayScreenRecording);

    if (multiDisplayScreenRecording) {
      const device3 = new MockAdbDeviceConnection(
          '35562',
          'Pixel 6',
          AdbDeviceState.AVAILABLE,
          component,
          ['12345 Extra Info'],
          false,
      );
      component.onDevicesChange([device3]);
      await dom.whenStable();
      checkMediaBasedConfig(['12345 Extra Info'], false);
    }
  }

  function checkMediaBasedConfig(
      displays: string[],
      multiDisplayScreenRecording: boolean,
  ) {
    const screenRecordingConfig =
        assertDefined(
            component.traceConfig()[UiTraceTarget.SCREEN_RECORDING].config,
            )
            .selectionConfigs[0];
    const screenshotConfig =
        assertDefined(
            component.dumpConfig()[UiTraceTarget.SCREENSHOT].config,
            )
            .selectionConfigs[0];
    const displayOptions = displays.map((d) => {
      return {value: d};
    });
    expect(screenRecordingConfig.options).toEqual(displayOptions);
    expect(screenshotConfig.options).toEqual(displayOptions);
    expect(screenRecordingConfig.value)
        .toEqual(
            multiDisplayScreenRecording ? [] : '',
        );
  }

  function checkProtologConfig(groups: string[]) {
    const config = assertDefined(
                       component.traceConfig()[UiTraceTarget.PROTO_LOG].config,
                       )
                       .selectionConfigs[0];
    expect(config.options).toEqual(makeProtologGroupOptions(groups));
    expect(config.value).toEqual([]);
  }

  async function changeConnection(index: number) {
    const selector = '.connection-tabs .mdc-tab__text-label';
    await dom.clickByIndexAndWaitStable(selector, index);
  }

  async function changeConfigTab(index: number) {
    const selector = '.target-tabs .mdc-tab__text-label';
    await dom.clickByIndexAndWaitStable(selector, index);
  }
});

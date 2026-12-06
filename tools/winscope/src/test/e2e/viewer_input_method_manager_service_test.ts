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

import {By, WebDriver} from 'selenium-webdriver';

import {applyStateToHierarchyOptions, changeRealTimestampInWinscope, checkFinalRealTimestamp, checkInitialRealTimestamp, checkItemInPropertiesTreeByName, checkTimelineTraceSelector, checkWinscopeRealTimestamp, collapseAdditionalProperties, getDriver, loadTraceAndCheckViewer, selectItemInHierarchy, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer Input Method Manager Service', () => {
  const viewerSelector = 'viewer-input-method';
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace from zip and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      ['archives/deployment_full_trace_phone_perfetto.zip'],
      'IME system_server',
      viewerSelector,
    );
    await checkTimelineTraceSelector({
      icon: 'keyboard_alt',
      color: 'rgba(255, 194, 75, 1)',
    });
    await checkInitialRealTimestamp('2022-11-21, 18:05:11.145');
    await checkFinalRealTimestamp('2022-11-21, 18:05:18.081');

    await changeRealTimestampInWinscope('2022-11-21, 18:05:14.713');
    await checkWinscopeRealTimestamp('18:05:14.713');

    await checkAdditionalProperties();
    await clickWmState();
    await checkWmStateProperties();

    await applyStateToHierarchyOptions(viewerSelector, false);
    await collapseAdditionalProperties(viewerSelector);
    await selectItemInHierarchy(viewerSelector, 'inputMethodManagerService');
    await checkManagerServiceProperties();
  });

  async function checkAdditionalProperties() {
    const additionalPropertiesList = await driver.findElements(
      By.css('ime-additional-properties'),
    );
    expect(additionalPropertiesList.length > 0).toBeTruthy();
    const additionalProperty = additionalPropertiesList[0];

    const wmState = await additionalProperty.findElement(
      By.css('.ime-manager-service .wm-state'),
    );
    const wmStateTimestamp = await wmState.getText();
    expect(wmStateTimestamp).toBe('2022-11-21, 18:05:14.714');

    const insetsSourceProvider = await additionalProperty.findElement(
      By.css('.insets-source-provider'),
    );
    const insetsSourceProviderText = await insetsSourceProvider.getText();
    expect(insetsSourceProviderText).toEqual(
      'IME Insets Source Provider\nSource Frame:\nnull\nSource Visible: null\nSource Visible Frame:\nnull\nPosition: x: 136, y: 74\nIsLeashReadyForDispatching: true\nControllable: true',
    );

    const target =
      'com.google.android.apps.messaging/com.google.android.apps.messaging.ui.search.ZeroStateSearchActivity';
    const controlTargetText = await (
      await additionalProperty.findElement(By.css('.ime-control-target'))
    ).getText();
    expect(controlTargetText).toContain(target);

    const inputTargetText = await (
      await additionalProperty.findElement(By.css('.ime-input-target'))
    ).getText();
    expect(inputTargetText).toContain(target);

    const layeringTargetText = await (
      await additionalProperty.findElement(By.css('.ime-layering-target'))
    ).getText();
    expect(layeringTargetText).toContain(target);
  }

  async function clickWmState() {
    const wmStateButton = await driver.findElement(
      By.css('ime-additional-properties .ime-manager-service button'),
    );
    await wmStateButton.click();
  }

  async function checkWmStateProperties() {
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'interactiveState',
      'interactiveState:\nINTERACTIVE_STATE_AWAKE',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'windowFramesValid',
      'windowFramesValid:\ntrue',
    );
  }

  async function checkManagerServiceProperties() {
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'fieldId',
      'fieldId:\n2131430027',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'curToken',
      'curToken:\nandroid.os.Binder@a75e797',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'curFocusedWindowSoftInputMode',
      'curFocusedWindowSoftInputMode:\nSTATE_UNSPECIFIED|ADJUST_RESIZE',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'inputShown',
      'inputShown:\ntrue',
    );
  }
});

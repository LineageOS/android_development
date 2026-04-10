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

import {applyStateToHierarchyOptions, changeRealTimestampInWinscope, checkFinalRealTimestamp, checkInitialRealTimestamp, checkItemInPropertiesTreeByName, checkTimelineTraceSelector, checkWinscopeRealTimestamp, collapseAdditionalProperties, getDriver, loadTraceAndCheckViewer, scrollDown, selectItemInHierarchy, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer Input Method Clients', () => {
  const viewerSelector = 'viewer-input-method';
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000, 60000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace from zip and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      'archives/deployment_full_trace_phone_perfetto.zip',
      'IME Clients',
      viewerSelector,
    );
    await checkTimelineTraceSelector({
      icon: 'keyboard_alt',
      color: 'rgba(255, 150, 75, 1)',
    });
    await checkInitialRealTimestamp('2022-11-21, 18:05:11.145');
    await checkFinalRealTimestamp('2022-11-21, 18:05:18.245');

    await changeRealTimestampInWinscope('2022-11-21, 18:05:14.969');
    await checkWinscopeRealTimestamp('18:05:14.969');

    await checkAdditionalProperties();
    await clickWmState();
    await checkWmStateProperties();
    await clickImeContainer();
    await checkImeContainerProperties();
    await clickInputMethodSurface();
    await checkInputMethodSurfaceProperties();

    await scrollDown(
      `${viewerSelector} .hierarchy-view .tree-scroll`,
      `${viewerSelector} hierarchy-view [id="nodeInputMethod#765"]`,
    );
    await selectItemInHierarchy(viewerSelector, 'InputMethod#765');
    await checkInputMethodLayerProperties();

    await applyStateToHierarchyOptions(viewerSelector, true);
    await checkHierarchy();
  });

  async function checkHierarchy() {
    await collapseAdditionalProperties(viewerSelector);
    const nodes = await driver.findElements(
      By.css(`${viewerSelector} hierarchy-view .node`),
    );

    expect(nodes.length).toBe(5);
    expect(await nodes[0].getText()).toContain(
      'InputMethodClientsTraceProto - 2022-11-21, 18:05:14.970 - InsetsSourceConsumer#notifyAnimationFinished',
    );
    expect(await nodes[1].getText()).toContain('253 - SfSubtree - Task=8#253');
    expect(await nodes[2].getText()).toContain(
      '778 - Letterbox - left#778HWCV',
    );
    expect(await nodes[3].getText()).toContain(
      '786 - com.google.(...).ZeroStateSearchActivity#786HWCV',
    );
    expect(await nodes[4].getText()).toContain('765 - InputMethod#765HWCV');
  }

  async function checkInputMethodLayerProperties() {
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'activeBuffer',
      'activeBuffer:\nw: 1006, h: 2204, stride: 268437760, format: 1',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'bufferTransform',
      'bufferTransform:\nROT_270',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'hwcCompositionType',
      'hwcCompositionType:\nHWC_TYPE_DEVICE',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'bounds',
      'bounds:\n(0, 0) - (2204, 1006)',
    );
  }

  async function checkAdditionalProperties() {
    const additionalProperty = await driver.findElement(
      By.css('ime-additional-properties'),
    );

    const sfState = await additionalProperty.findElement(By.css('.sf-state'));
    const sfStateTimestamp = await sfState.getText();
    expect(sfStateTimestamp).toBe('2022-11-21, 18:05:14.902');

    const wmState = await additionalProperty.findElement(By.css('.wm-state'));
    const wmStateTimestamp = await wmState.getText();
    expect(wmStateTimestamp).toBe('2022-11-21, 18:05:14.896');

    const focusSection = await additionalProperty.findElement(By.css('.focus'));
    const focusSectionText = await focusSection.getText();
    expect(focusSectionText).toContain(
      'Focused App: com.google.android.apps.messaging/.ui.search.ZeroStateSearchActivity',
    );
    expect(focusSectionText).toContain(
      'Focused Activity: {8170434 com.google.android.apps.messaging/.ui.search.ZeroStateSearchActivity} state=RESUMED visible=true',
    );
    expect(focusSectionText).toContain(
      'Focused Window: {25d7778 com.google.android.apps.messaging/com.google.android.apps.messaging.ui.search.ZeroStateSearchActivity EXITING} type=TYPE_BASE_APPLICATION cf={empty} pf=(136, 0) - (2340, 1080)',
    );
    expect(focusSectionText).toContain(
      'Focused Window Color: {empty}, alpha: 1',
    );
    expect(focusSectionText).toContain(
      'Input Control Target Frame:\nLeft\nTop\nRight\nBottom\n136\n0\n2340\n1080',
    );

    const visibilitySection = await additionalProperty.findElement(
      By.css('.visibility'),
    );
    const visibilitySectionText = await visibilitySection.getText();
    expect(visibilitySectionText).toEqual(
      'Visibility\nInputMethod Window: true\nInputMethod Surface: false',
    );

    const imeContainer = await additionalProperty.findElement(
      By.css('.ime-container'),
    );
    const imeContainerText = await imeContainer.getText();
    expect(imeContainerText).toEqual(
      'Ime Container\nZOrderRelativeOfId: 780\nZ: 1',
    );

    const inputMethodSurface = await additionalProperty.findElement(
      By.css('.input-method-surface'),
    );
    const inputMethodSurfaceText = await inputMethodSurface.getText();
    expect(inputMethodSurfaceText).toContain(
      'Screen Bounds:\nLeft\nTop\nRight\nBottom\n-10800\n-23400\n10800\n23400',
    );
    expect(inputMethodSurfaceText).toContain(
      'Rect:\nLeft\nTop\nRight\nBottom\n-10936\n-23548\n10664\n23252',
    );
  }

  async function clickWmState() {
    const wmStateButton = await driver.findElement(
      By.css('ime-additional-properties .wm-state-button'),
    );
    await wmStateButton.click();
  }

  async function checkWmStateProperties() {
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'screenState',
      'screenState:\nSCREEN_STATE_ON',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'focusedApp',
      'focusedApp:\ncom.google.android.apps.messaging/.ui.search.ZeroStateSearchActivity',
    );
  }

  async function clickImeContainer() {
    const imeStateButton = await driver.findElement(
      By.css('ime-additional-properties .ime-container-button'),
    );
    await imeStateButton.click();
  }

  async function checkImeContainerProperties() {
    await checkItemInPropertiesTreeByName(viewerSelector, 'id', 'id:\n12');

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'bounds',
      'bounds:\n(-10800, -23400) - (10800, 23400)',
    );
  }

  async function clickInputMethodSurface() {
    const imeStateButton = await driver.findElement(
      By.css('ime-additional-properties .input-method-surface-button'),
    );
    await imeStateButton.click();
  }

  async function checkInputMethodSurfaceProperties() {
    await checkItemInPropertiesTreeByName(viewerSelector, 'id', 'id:\n795');

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'position',
      'position:\nx: 136, y: 148',
    );

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'transform',
      'transform:\nTRANSLATE',
    );
  }
});

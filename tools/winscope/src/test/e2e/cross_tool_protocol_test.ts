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

import {changeNsTimestampInWinscope, checkServerIsUp, checkWinscopeNsTimestamp, clickViewTracesButton, closeSnackBar, getDriver, getFixturePath, quitDriver, REMOTE_TOOL_MOCK_URL, setTimeouts, tryDismissUserGuide,} from './helpers';

describe('Cross-Tool Protocol', () => {
  const TIMESTAMP_IN_FILES_MESSAGE_REALTIME = '1659107090327674405';
  const DEFAULT_TIMEOUT_MS = 40000;
  let driver: WebDriver;

  beforeEach(async () => {
    await quitDriver();
    driver = await getDriver();
    await driver.manage().timeouts().setScriptTimeout(DEFAULT_TIMEOUT_MS);
    await setTimeouts(DEFAULT_TIMEOUT_MS);
    await checkServerIsUp('Remote tool mock', REMOTE_TOOL_MOCK_URL);
    await driver.get(REMOTE_TOOL_MOCK_URL);
    await driver.wait(
      async () => {
        const handles = await driver.getAllWindowHandles();
        return handles.length === 1;
      },
      20000,
      'Remote tool mock tab is not open',
    );
  });

  it('allows communication with ABT', async () => {
    const TIMESTAMP_FROM_ABT_TO_WINSCOPE = '1684247274018192053';
    const INITIAL_TRACE_TIMESTAMP = '1684147302345002374';
    const TRACE_TIMESTAMP_CLOSEST_TO_ABT = '1684149608528382581';
    const TIMESTAMP_FROM_WINSCOPE = '1670509913000000000';

    await openWinscopeTabFromRemoteTool();
    await waitWinscopeTabIsOpen();

    await sendBugreportToWinscope();
    await checkWinscopeRendersUploadView();
    await closeWinscopeSnackBar();

    await clickWinscopeViewTracesButton(true);
    await tryDismissWinscopeUserGuide();
    await checkWinscopeRenderedSurfaceFlingerView();
    await checkWinscopeRenderedAllViewTabs();
    await checkWinscopeTimestamp(INITIAL_TRACE_TIMESTAMP);

    await sendRealtimeTimestampToWinscope(TIMESTAMP_FROM_ABT_TO_WINSCOPE);
    await checkWinscopeTimestamp(TRACE_TIMESTAMP_CLOSEST_TO_ABT);

    await sendTimestampToRemoteTool(TIMESTAMP_FROM_WINSCOPE);
    await checkRemoteToolRealtimeTimestamp(TIMESTAMP_FROM_WINSCOPE);
  });

  it('allows communication with Perfetto', async () => {
    // real-to-boottime offset = 1659107074601779989
    const TIMESTAMP_FROM_PERFETTO_BOOTTIME = '15795654466';
    const TIMESTAMP_FROM_PERFETTO_REALTIME = '1659107090397434455';
    const TIMESTAMP_FROM_WINSCOPE_BOOTTIME = '15970486213';
    const TIMESTAMP_FROM_WINSCOPE_REALTIME = '1659107090572266202';

    await openWinscopeTabFromRemoteTool();
    await waitWinscopeTabIsOpen();

    await sendFilesToWinscope();
    await checkWinscopeRendersUploadView();

    await clickWinscopeViewTracesButton(false);
    await tryDismissWinscopeUserGuide();
    await checkWinscopeRenderedSurfaceFlingerView();
    await checkWinscopeTimestamp(TIMESTAMP_IN_FILES_MESSAGE_REALTIME);

    await sendBoottimeTimestampToWinscope(TIMESTAMP_FROM_PERFETTO_BOOTTIME);
    await checkWinscopeTimestamp(TIMESTAMP_FROM_PERFETTO_REALTIME);

    await sendTimestampToRemoteTool(TIMESTAMP_FROM_WINSCOPE_REALTIME);
    await checkRemoteToolBoottimeTimestamp(TIMESTAMP_FROM_WINSCOPE_BOOTTIME);
  });

  it('can turn timestamp sync off/on', async () => {
    // real-to-boottime offset = 1659107074601779989
    const TIMESTAMP_FROM_PERFETTO_BOOTTIME = '15725894416';

    await openWinscopeTabFromRemoteTool();
    await waitWinscopeTabIsOpen();

    await sendFilesToWinscope();
    await checkWinscopeRendersUploadView();

    await clickWinscopeViewTracesButton(false);
    await tryDismissWinscopeUserGuide();
    await checkWinscopeRenderedSurfaceFlingerView();

    await clickCrossToolSyncButton();

    await checkWinscopeTimestamp(TIMESTAMP_IN_FILES_MESSAGE_REALTIME);
    await sendBoottimeTimestampToWinscope(TIMESTAMP_FROM_PERFETTO_BOOTTIME);
    await checkWinscopeTimestamp(TIMESTAMP_IN_FILES_MESSAGE_REALTIME);

    await checkRemoteToolBoottimeTimestamp('');
    await sendTimestampToRemoteTool(TIMESTAMP_IN_FILES_MESSAGE_REALTIME);
    await checkRemoteToolBoottimeTimestamp('');
  });

  async function openWinscopeTabFromRemoteTool() {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const buttonElement = await driver.findElement(
      By.css('.button-open-winscope'),
    );
    await buttonElement.click();
  }

  async function sendBugreportToWinscope() {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const inputFileElement = await driver.findElement(
      By.css('.button-send-bugreport'),
    );
    await inputFileElement.sendKeys(
      getFixturePath('bugreports/bugreport_stripped.zip'),
    );
  }

  async function sendFilesToWinscope() {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const inputFileElement = await driver.findElement(
      By.css('.button-send-files'),
    );
    await inputFileElement.sendKeys(
      getFixturePath('traces/perfetto/layers_trace.perfetto-trace'),
    );
  }

  async function checkWinscopeRendersUploadView() {
    await driver.switchTo().window(await getWindowHandleWinscope());
    const elements = await driver.findElements(By.css('.uploaded-files'));
    expect(elements.length > 0).toBeTruthy();
  }

  async function clickWinscopeViewTracesButton(forceKeepLegacy: boolean) {
    await driver.switchTo().window(await getWindowHandleWinscope());
    await clickViewTracesButton(forceKeepLegacy);
  }

  async function closeWinscopeSnackBar() {
    await driver.switchTo().window(await getWindowHandleWinscope());
    await closeSnackBar();
  }

  async function tryDismissWinscopeUserGuide() {
    await driver.switchTo().window(await getWindowHandleWinscope());
    await tryDismissUserGuide();
  }

  async function waitWinscopeTabIsOpen() {
    await driver.wait(
      async () => {
        const handles = await driver.getAllWindowHandles();
        if (handles.length < 2) return false;
        await driver.switchTo().window(await getWindowHandleWinscope());
        const elements = await driver.findElements(By.css('upload-traces'));
        return elements.length > 0;
      },
      20000,
      'The Winscope tab did not open',
    );
  }

  async function checkWinscopeRenderedSurfaceFlingerView() {
    await driver.switchTo().window(await getWindowHandleWinscope());
    const elements = await driver.findElements(
      By.css('viewer-surface-flinger'),
    );
    expect(elements.length > 0).toBeTruthy();
  }

  async function checkWinscopeRenderedAllViewTabs() {
    const tabParagraphs = await driver.findElements(
      By.css('.tabs-navigation-bar .tab-title'),
    );

    const actualTabParagraphs = await Promise.all(
      tabParagraphs.map(async (paragraph) => await paragraph.getText()),
    );

    const expectedTabParagraphs = [
      'Search',
      'Surface Flinger',
      'Transactions',
      'Transitions',
      'Window Manager Dump',
    ];

    expect(actualTabParagraphs.sort()).toEqual(expectedTabParagraphs.sort());
  }

  async function sendRealtimeTimestampToWinscope(value: string) {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const inputElement = await driver.findElement(By.css('.input-timestamp'));
    await inputElement.sendKeys(value);
    const buttonElement = await driver.findElement(
      By.css('.button-send-realtime-timestamp'),
    );
    await buttonElement.click();
  }

  async function sendBoottimeTimestampToWinscope(value: string) {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const inputElement = await driver.findElement(By.css('.input-timestamp'));
    await inputElement.sendKeys(value);
    const buttonElement = await driver.findElement(
      By.css('.button-send-boottime-timestamp'),
    );
    await buttonElement.click();
  }

  async function sendTimestampToRemoteTool(value: string) {
    await driver.switchTo().window(await getWindowHandleWinscope());
    await changeNsTimestampInWinscope(value);
  }

  async function checkWinscopeTimestamp(expectedValue: string) {
    await driver.switchTo().window(await getWindowHandleWinscope());
    await checkWinscopeNsTimestamp(expectedValue);
  }

  async function checkRemoteToolRealtimeTimestamp(expectedValue: string) {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const paragraphElement = await driver.findElement(
      By.css('.paragraph-received-realtime-timestamp'),
    );
    const actualValue = await paragraphElement.getText();
    expect(actualValue).toEqual(expectedValue);
  }

  async function checkRemoteToolBoottimeTimestamp(expectedValue: string) {
    await driver.switchTo().window(await getWindowHandleRemoteToolMock());
    const paragraphElement = await driver.findElement(
      By.css('.paragraph-received-boottime-timestamp'),
    );
    const actualValue = await paragraphElement.getText();
    expect(actualValue).toEqual(expectedValue);
  }

  async function getWindowHandleRemoteToolMock(): Promise<string> {
    const handles = await driver.getAllWindowHandles();
    expect(handles.length).toBeGreaterThan(0);
    return handles[0];
  }

  async function getWindowHandleWinscope(): Promise<string> {
    const handles = await driver.getAllWindowHandles();
    expect(handles.length).toBe(2);
    return handles[1];
  }

  async function clickCrossToolSyncButton() {
    const button = await driver.findElement(By.css('.cross-tool-sync-button'));
    await button.click();
  }
});

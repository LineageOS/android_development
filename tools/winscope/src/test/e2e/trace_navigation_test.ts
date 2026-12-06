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

import {By, WebDriver, WebElement} from 'selenium-webdriver';

import {clickUploadNewButton, clickViewTracesButton, closeSnackBar, getDriver, setTimeouts, tryDismissUserGuide, uploadFixture, WINSCOPE_URL,} from './helpers';

describe('Trace navigation', () => {
  const DEFAULT_TIMEOUT_MS = 5000;
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(DEFAULT_TIMEOUT_MS);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('can go between home and trace view pages correctly', async () => {
    await uploadFixture('traces/perfetto/layers_trace.perfetto-trace');
    await checkHomepage();
    await closeSnackBar();
    await clickViewTracesButton(false);
    await tryDismissUserGuide();
    await checkTraceViewPage();

    await clickUploadNewButton();
    await checkHomepage();
  });

  it('discards legacy traces', async () => {
    await uploadFixture('archives/deployment_full_trace_phone_legacy.zip');
    await clickViewTracesButton(false);
    await tryDismissUserGuide();
    const screenRecording = await driver.findElement(
      By.css('viewer-media-based'),
    );
    expect(await screenRecording.isDisplayed()).toBeTruthy();
    const tabs = await driver.findElements(By.css('.tab'));
    expect(tabs.length).toBe(0);
  });

  it('converts legacy traces', async () => {
    await uploadFixture('archives/deployment_full_trace_phone_legacy.zip');
    await clickViewTracesButton(true);
    await tryDismissUserGuide();
    const screenRecording = await driver.findElement(
      By.css('viewer-media-based'),
    );
    expect(await screenRecording.isDisplayed()).toBeTruthy();
    const tabs = await driver.findElements(By.css('.tab'));
    expect(tabs.length).toBe(4);
  });

  async function checkHomepage() {
    const toolbar = await driver.findElement(By.css('.toolbar'));
    const elements = [
      await toolbar.findElement(By.css('.app-title')),
      await toolbar.findElement(By.css('.documentation')),
      await toolbar.findElement(By.css('.report-bug')),
      await toolbar.findElement(By.css('.dark-mode')),
      await driver.findElement(By.css('.welcome-info')),
      await driver.findElement(By.css('collect-traces')),
      await driver.findElement(By.css('upload-traces')),
    ];
    await checkElementsPresent(elements);
  }

  async function checkTraceViewPage() {
    const toolbar = await driver.findElement(By.css('.toolbar'));
    const elements = [
      await toolbar.findElement(By.css('.app-title')),
      await toolbar.findElement(By.css('.file-descriptor')),
      await toolbar.findElement(By.css('.upload-new')),
      await toolbar.findElement(By.css('.save-button')),
      await toolbar.findElement(By.css('.documentation')),
      await toolbar.findElement(By.css('.report-bug')),
      await toolbar.findElement(By.css('.dark-mode')),
      await driver.findElement(By.css('viewer-surface-flinger')),
      await driver.findElement(By.css('timeline')),
    ];
    await checkElementsPresent(elements);
  }

  async function checkElementsPresent(elements: WebElement[]) {
    for (const el of elements) {
      expect(await el.isDisplayed()).toBeTruthy();
    }
  }
});

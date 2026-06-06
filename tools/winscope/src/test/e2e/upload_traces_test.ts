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

import {areMessagesEmitted, clickClearAllButton, clickCloseIcon, clickViewTracesButton, getDriver, loadBugReport, setTimeouts, uploadFixture, WINSCOPE_URL,} from './helpers';

describe('Upload traces', () => {
  const DEFAULT_TIMEOUT_MS = 40000;
  let driver: WebDriver;

  beforeAll(async () => {
    jasmine.DEFAULT_TIMEOUT_INTERVAL = DEFAULT_TIMEOUT_MS;
  });

  beforeEach(async () => {
    await setTimeouts(DEFAULT_TIMEOUT_MS);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('can clear all files', async () => {
    await loadBugReport(DEFAULT_TIMEOUT_MS);
    await clickClearAllButton();
    await checkNoFilesUploaded();
  });

  it('can remove a file using the close icon', async () => {
    await loadBugReport(DEFAULT_TIMEOUT_MS);
    await clickCloseIcon();
    await checkFileRemoved();
  });

  it('can replace an uploaded file with a new file', async () => {
    const dir = 'traces/perfetto/';
    const firstFile = 'layers_trace.perfetto-trace';
    const secondFile = 'layers_trace_with_duplicated_ids.perfetto-trace';
    await uploadFixture(dir + firstFile);
    await checkFileUploaded(firstFile);
    await uploadFixture(dir + secondFile);
    await checkFileReplaced(firstFile, secondFile);
  });

  it('can process bugreport', async () => {
    await loadBugReport(DEFAULT_TIMEOUT_MS);
    await clickViewTracesButton(true);
    await checkRendersSurfaceFlingerView();
  });

  it("doesn't emit messages for valid trace file", async () => {
    await uploadFixture('traces/elapsed_and_real_timestamp/SurfaceFlinger.pb');
    expect(await areMessagesEmitted(DEFAULT_TIMEOUT_MS)).toBeFalsy();
  });

  async function checkRendersSurfaceFlingerView() {
    const elements = await driver.findElements(
      By.css('viewer-surface-flinger'),
    );
    expect(elements.length > 0).toBeTruthy();
  }

  async function checkNoFilesUploaded() {
    // default timeout to understand whether the messages where emitted or not.
    await driver.manage().timeouts().implicitlyWait(1000);
    const filesUploaded =
      (await driver.findElements(By.css('.uploaded-files'))).length > 0;
    await driver.manage().timeouts().implicitlyWait(DEFAULT_TIMEOUT_MS);
    expect(filesUploaded).toBeFalsy();
  }

  async function checkFileRemoved() {
    const text = await driver.findElement(By.css('.uploaded-files')).getText();
    expect(text).toContain('Window Manager');
    expect(text).not.toContain('Surface Flinger');
    expect(text).toContain('Transactions');
    expect(text).toContain('Transitions');
  }

  async function checkFileUploaded(file: string) {
    const text = await driver.findElement(By.css('.uploaded-files')).getText();
    expect(text).toContain('Surface Flinger');
    expect(text).toContain(file);
  }

  async function checkFileReplaced(firstFile: string, secondFile: string) {
    const text = await driver.findElement(By.css('.uploaded-files')).getText();
    expect(text).toContain('Surface Flinger');
    expect(text).not.toContain(firstFile);
    expect(text).toContain(secondFile);
  }
});

/*
 * Copyright (C) 2026 The Android Open Source Project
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

import {checkFinalRealTimestamp, checkInitialRealTimestamp, checkScrollPresent, checkTimelineTraceSelector, checkTotalScrollEntries, checkWinscopeRealTimestamp, getDriver, loadTraceAndCheckViewer, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer Jank CUJs', () => {
  let driver: WebDriver;
  const viewerSelector = 'viewer-jank-cujs';
  const totalEntries = 3;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      ['traces/perfetto/cujs.perfetto-trace'],
      'Jank CUJs',
      viewerSelector,
    );
    await checkScrollPresent(viewerSelector);
    await checkTotalScrollEntries(viewerSelector, totalEntries);
    await checkTimelineTraceSelector({
      icon: 'label',
      color: 'rgba(255, 99, 184, 1)',
    });
    await checkFinalRealTimestamp('2025-08-07, 15:36:02.770');
    await checkInitialRealTimestamp('2025-08-07, 15:36:01.364');
    const entry = await driver.findElement(
      By.css(`${viewerSelector} .scroll .entry[item-id="0"]`),
    );
    await checkFirstEntry(entry);

    await (await entry.findElement(By.css('.end-time .time-button'))).click();
    await checkWinscopeRealTimestamp('15:36:01.879');
    await (await entry.findElement(By.css('.start-time button'))).click();
    await checkWinscopeRealTimestamp('15:36:01.364');
  });

  async function checkFirstEntry(entry: WebElement) {
    const type = await entry.findElement(By.css('.jank-cuj-type'));
    expect(await type.getText()).toBe('LAUNCHER_APP_LAUNCH_FROM_ICON');

    const start = await entry.findElement(By.css('.start-time'));
    expect(await start.getText()).toBe('15:36:01.364');

    const end = await entry.findElement(By.css('.end-time'));
    expect(await end.getText()).toBe('15:36:01.879');

    const duration = await entry.findElement(By.css('.duration'));
    expect(await duration.getText()).toBe('515 ms');

    const status = await entry.findElement(By.css('.status'));
    expect(await status.getText()).toBe('EXECUTED\ncheck');
  }
});

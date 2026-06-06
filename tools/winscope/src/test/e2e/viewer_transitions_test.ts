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
import {By, WebDriver, WebElement} from 'selenium-webdriver';

import {changeRealTimestampInWinscope, checkFinalNsTimestamp, checkInitialRealTimestamp, checkItemInPropertiesTreeByIndex, checkItemInPropertiesTreeByName, checkSelectFilter, checkWinscopeRealTimestamp, getDriver, loadTraceAndCheckViewer, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer Transitions', () => {
  const viewerSelector = 'viewer-transitions';
  const totalEntries = 5;
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      ['traces/perfetto/shell_transitions_trace.perfetto-trace'],
      'Transitions',
      viewerSelector,
    );

    await checkFinalNsTimestamp('1700573433279359351 ns', '14:30:33.279');
    await checkInitialRealTimestamp('2023-11-21, 14:30:25.448');

    await changeRealTimestampInWinscope('2023-11-21, 14:30:26.515');
    await checkCurrentEntry();
    await checkSelectedEntry();

    let entry = await getEntryForTimeButtonChecks();
    await (await entry.findElement(By.css('.send-time .time-button'))).click();
    await checkWinscopeRealTimestamp('14:30:26.515');
    entry = await getEntryForTimeButtonChecks();
    await (await entry.findElement(By.css('.dispatch-time button'))).click();
    await checkWinscopeRealTimestamp('14:30:26.522');

    await checkFilter('.transition-type', ['TO_FRONT'], 1);
    await checkFilter(
      '.handler',
      ['com.android.wm.shell.transition.DefaultMixedHandler'],
      2,
    );
    await checkFilter('.participants', ['398', '472'], 3);
    await checkFilter('.flags', ['0x0'], 3);
    await checkFilter('.status', ['MERGED'], 1);
  });

  async function getEntryForTimeButtonChecks() {
    return await driver.findElement(
      By.css(`${viewerSelector} .scroll .entry[item-id="1"]`),
    );
  }

  async function checkCurrentEntry() {
    const locator = By.css(`${viewerSelector} .scroll .current`);
    await driver.wait(
      async () => {
        const current = await driver.findElement(locator);
        const id = await current.findElement(By.css('.transition-id'));
        return (await id.getText()) === '33';
      },
      1000,
      `Current entry not transition 33`,
    );
    const current = await driver.findElement(locator);
    await checkEntryColumns(current, [
      '33',
      'TO_FRONT',
      '14:30:26.515',
      '14:30:26.522',
      '2,554 ms',
      'com.android.wm.shell.recents.RecentsTransitionHandler',
      'Layers: 47, 398, 67\nWindows: 0x97b5518, 0xb887160, 0xa884527',
      'TRANSIT_FLAG_IS_RECENTS',
      'PLAYED\ncheck',
    ]);
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'finishTransactionId',
      'finishTransactionId:\n5811090758257',
    );
    await checkItemInPropertiesTreeByIndex(
      viewerSelector,
      3,
      'flags:\nFLAG_MOVED_TO_TOP | FLAG_SHOW_WALLPAPER',
    );
  }

  async function checkSelectedEntry() {
    const entries = await driver.findElements(
      By.css(`${viewerSelector} .scroll .entry`),
    );
    const transition35 = entries[3];
    await transition35.click();
    const selected = await driver.findElement(
      By.css(`${viewerSelector} .scroll .selected`),
    );
    await checkEntryColumns(selected, [
      '35',
      'OPEN',
      'N/A',
      '14:30:33.279',
      'N/A',
      'N/A',
      'Layers: 489, 472\nWindows: 0x5ba3da0, 0xc5f6ee4',
      '0x0',
      'MERGED\nmerge',
    ]);
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'startTransactionId',
      'startTransactionId:\n5811090759955',
    );
    await checkItemInPropertiesTreeByIndex(
      viewerSelector,
      6,
      'windowId:\n0x5ba3da0',
    );
  }

  async function checkEntryColumns(entry: WebElement, columns: string[]) {
    const id = await entry.findElement(By.css('.transition-id'));
    expect(await id.getText()).toBe(columns[0]);

    const type = await entry.findElement(By.css('.transition-type'));
    expect(await type.getText()).toBe(columns[1]);

    const sendTime = await entry.findElement(By.css('.send-time'));
    expect(await sendTime.getText()).toBe(columns[2]);

    const dispatchTime = await entry.findElement(By.css('.dispatch-time'));
    expect(await dispatchTime.getText()).toBe(columns[3]);

    const duration = await entry.findElement(By.css('.duration'));
    expect(await duration.getText()).toBe(columns[4]);

    const handler = await entry.findElement(By.css('.handler'));
    expect(await handler.getText()).toBe(columns[5]);

    const participants = await entry.findElement(By.css('.participants'));
    expect(await participants.getText()).toBe(columns[6]);

    const flags = await entry.findElement(By.css('.flags'));
    expect(await flags.getText()).toBe(columns[7]);

    const status = await entry.findElement(By.css('.status'));
    expect(await status.getText()).toBe(columns[8]);
  }

  async function checkFilter(
    filter: string,
    options: string[],
    expected: number,
  ) {
    await checkSelectFilter(
      viewerSelector,
      filter,
      options,
      expected,
      totalEntries,
      true,
    );
  }
});

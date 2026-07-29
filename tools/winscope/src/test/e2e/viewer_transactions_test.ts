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

import {changeRealTimestampInWinscope, checkFinalRealTimestamp, checkInitialRealTimestamp, checkItemInPropertiesTreeByName, checkScrollPresent, checkSelectFilter, checkTimelineTraceSelector, checkTotalScrollEntries, checkWinscopeRealTimestamp, getDriver, loadTraceAndCheckViewer, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer Transactions', () => {
  const viewerSelector = 'viewer-transactions';
  const totalEntries = 9534;
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(2000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace from zip and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      ['archives/deployment_full_trace_phone_perfetto.zip'],
      'Transactions',
      viewerSelector,
    );
    await checkScrollPresent(viewerSelector);
    await checkTotalScrollEntries(viewerSelector, totalEntries, true);
    await checkTimelineTraceSelector({
      icon: 'show_chart',
      color: 'rgba(13, 101, 45, 1)',
    });
    await checkFinalRealTimestamp('2022-11-21, 18:05:19.592');
    await checkInitialRealTimestamp('2022-11-21, 11:36:19.513');

    await changeRealTimestampInWinscope('2022-11-21, 18:05:17.505');
    await checkWinscopeRealTimestamp('18:05:17.505');
    await checkCurrentEntry();
    await checkSelectFilter(
      viewerSelector,
      '.pid',
      ['6914'],
      2,
      totalEntries,
      true,
    );
    await checkSelectFilter(
      viewerSelector,
      '.uid',
      ['10161'],
      16,
      totalEntries,
      true,
    );
    await checkSelectFilter(
      viewerSelector,
      '.flags',
      ['eBackgroundBlurRadiusChanged'],
      10,
      totalEntries,
      true,
    );
  });

  async function checkCurrentEntry() {
    const currentEntry = await driver.findElement(
      By.css(`${viewerSelector} .scroll .current`),
    );

    const transactionId = await currentEntry.findElement(
      By.css('.transaction-id'),
    );
    expect(await transactionId.getText()).toBe('7975754272149');

    const vsyncId = await currentEntry.findElement(By.css('.vsyncid'));
    expect(await vsyncId.getText()).toBe('93389');

    const pid = await currentEntry.findElement(By.css('.pid'));
    expect(await pid.getText()).toBe('1857');

    const uid = await currentEntry.findElement(By.css('.uid'));
    expect(await uid.getText()).toBe('1000');

    const type = await currentEntry.findElement(By.css('.transaction-type'));
    expect(await type.getText()).toBe('LAYER_CHANGED');

    const layerOrDisplayId = await currentEntry.findElement(
      By.css('.layer-or-display-id'),
    );
    expect(await layerOrDisplayId.getText()).toBe('798');

    const whatString =
      'eLayerChanged | eAlphaChanged | eFlagsChanged | eReparent | eColorChanged | eHasListenerCallbacksChanged';
    const what = await currentEntry.findElement(By.css('.flags'));
    expect(await what.getText()).toEqual(whatString);

    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'what',
      'what:\n' + whatString,
      undefined,
      false,
    );
    await checkItemInPropertiesTreeByName(
      viewerSelector,
      'color',
      'color:\n#1b1b1b (0.106, 0.106, 0.106)',
      undefined,
      false,
    );
  }
});

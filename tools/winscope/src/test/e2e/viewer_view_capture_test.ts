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

import {By, WebDriver} from 'selenium-webdriver';

import {changeRealTimestampInWinscope, checkFinalRealTimestamp, checkInitialRealTimestamp, checkTimelineTraceSelector, checkWinscopeRealTimestamp, filterHierarchy, getDriver, loadTraceAndCheckViewer, selectItemInHierarchy, setTimeouts, WINSCOPE_URL,} from './helpers';

describe('Viewer View Capture', () => {
  const viewerSelector = 'viewer-view-capture';
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace and navigates correctly', async () => {
    await loadTraceAndCheckViewer(
      ['traces/perfetto/viewcapture_two_windows.perfetto-trace'],
      'View Capture',
      viewerSelector,
    );
    await checkTimelineTraceSelector({
      icon: 'filter_none',
      color: 'rgba(89, 202, 119, 1)',
    });
    await checkInitialRealTimestamp('2023-08-10, 18:42:16.293');
    await checkFinalRealTimestamp('2023-08-10, 18:44:13.390');

    await changeRealTimestampInWinscope('2023-08-10, 18:43:17.407');
    await checkWinscopeRealTimestamp('18:43:17.407');
    await filterHierarchy(viewerSelector, 'StashedHandleView');
    await selectItemInHierarchy(
      viewerSelector,
      'com.android.launcher3.taskbar.StashedHandleView@63457369',
    );
    await checkViewProperties();

    const miniTimeline = await driver.findElement(
      By.css('#mini-timeline-canvas'),
    );
    const timelineSize = await miniTimeline.getSize();
    const slider = await driver.findElement(By.css('slider'));
    const sliderSize = await slider.getSize();
    const actions = driver
      .actions()
      .mouseMove(miniTimeline)
      .mouseMove({
        x: 0,
        y: Math.round(timelineSize.height / 2 - (sliderSize.height * 3) / 2),
      })
      .click();
    await actions.perform();
    await checkFinalRealTimestamp('2023-08-10, 18:44:27.287');
    await checkInitialRealTimestamp('2023-08-10, 18:43:14.989');
  });

  async function checkViewProperties() {
    const curatedPropertiesList = await driver.findElements(
      By.css('view-capture-property-groups'),
    );
    expect(curatedPropertiesList.length > 0).toBeTruthy();
    const curatedProperties = curatedPropertiesList[0];

    const translationY = await curatedProperties.findElement(
      By.css('.translationy'),
    );
    const translationYText = await translationY.getText();
    expect(translationYText).toEqual('Translation Y: -115.284');

    const willNotDraw = await curatedProperties.findElement(
      By.css('.will-not-draw'),
    );
    const willNotDrawText = await willNotDraw.getText();
    expect(willNotDrawText).toEqual('Will Not Draw: false');
  }
});

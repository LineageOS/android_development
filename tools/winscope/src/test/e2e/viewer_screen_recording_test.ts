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

import {clickViewTracesButton, closeSnackBar, getDriver, setTimeouts, uploadFixture, WINSCOPE_URL,} from './helpers';

describe('Viewer ScreenRecording', () => {
  const viewerSelector = 'viewer-media-based';
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes trace and renders view', async () => {
    await uploadFixture(
      'traces/elapsed_and_real_timestamp/screen_recording_metadata_v2.mp4',
    );
    await closeSnackBar();
    await clickViewTracesButton(false);

    const viewers = await driver.findElements(By.css(viewerSelector));
    expect(viewers.length > 0).toBeTruthy();

    const video = await driver.findElement(By.css(`${viewerSelector} video`));
    expect(await video.getAttribute('src')).toContain('blob:');
    expect(Number(await video.getAttribute('currentTime'))).toBeCloseTo(
      0,
      0.001,
    );
  });

  it('processes files and renders view with multiple recordings', async () => {
    await uploadFixture(
      'traces/elapsed_and_real_timestamp/screen_recording_metadata_v2.mp4',
      'traces/elapsed_and_real_timestamp/screen_recording_metadata_v2.mp4',
    );
    await closeSnackBar();
    await clickViewTracesButton(false);

    const viewers = await driver.findElements(By.css(viewerSelector));
    expect(viewers.length > 0).toBeTruthy();

    const video = await driver.findElement(By.css(`${viewerSelector} video`));
    const src = await video.getAttribute('src');
    expect(src).toContain('blob:');

    const overlayTitle = await driver.findElement(
      By.css(`${viewerSelector} .overlay-title`),
    );
    expect(await overlayTitle.getText()).toEqual(
      'screen_recording_metadata_v2',
    );

    const selectTrigger = await driver.findElement(
      By.css(`${viewerSelector} .mat-mdc-select-trigger`),
    );
    await selectTrigger.click();
    const options = await driver.findElements(By.css('.mat-mdc-option'));
    const option2 = options[options.length - 1];
    await option2.click();

    const newSrc = await video.getAttribute('src');
    expect(newSrc).toContain('blob:');
    expect(newSrc).not.toEqual(src);
  });
});

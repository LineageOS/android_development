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
import {By, WebDriver} from 'selenium-webdriver';

import {clickViewTracesButton, closeSnackBar, getDriver, setTimeouts, uploadFixture, WINSCOPE_URL,} from './helpers';

describe('Viewer Screenshot', () => {
  const viewerSelector = 'viewer-media-based';
  const canvasSelector = '#frameCanvasElementOverlay';
  let driver: WebDriver;

  beforeEach(async () => {
    await setTimeouts(1000);
    driver = await getDriver();
    await driver.get(WINSCOPE_URL);
  });

  it('processes file and renders view', async () => {
    await uploadFixture('traces/screenshot/screenshot.png');
    await closeSnackBar();
    await clickViewTracesButton(false);

    const viewers = await driver.findElements(By.css(viewerSelector));
    expect(viewers.length > 0).toBeTruthy();

    const img = await driver.findElement(
      By.css(`${viewerSelector} ${canvasSelector}`),
    );
    expect(img).toBeTruthy();
    expect(await img.getAttribute('height')).toBe('2400');
    expect(await img.getAttribute('width')).toBe('1080');
  });

  it('processes files and renders view with multiple screenshots', async () => {
    await uploadFixture(
      'traces/screenshot/screenshot.png',
      'traces/screenshot/screenshot_2.png',
    );
    await closeSnackBar();
    await clickViewTracesButton(false);

    const viewers = await driver.findElements(By.css(viewerSelector));
    expect(viewers.length > 0).toBeTruthy();

    const img = await driver.findElement(
      By.css(`${viewerSelector} ${canvasSelector}`),
    );
    expect(await img.getAttribute('height')).toBe('2400');
    expect(await img.getAttribute('width')).toBe('1080');

    const overlayTitle = await driver.findElement(
      By.css(`${viewerSelector} .overlay-title`),
    );
    expect(await overlayTitle.getText()).toBe('screenshot');

    const selectTrigger = await driver.findElement(
      By.css(`${viewerSelector} .mat-mdc-select-trigger`),
    );
    await selectTrigger.click();
    const options = await driver.findElements(By.css('.mat-mdc-option'));
    const option2 = options[options.length - 1];
    await option2.click();
    expect(await img.getAttribute('height')).toBe('2152');
    expect(await img.getAttribute('width')).toBe('2076');
    expect(await overlayTitle.getText()).toBe('screenshot_2');
  });
});

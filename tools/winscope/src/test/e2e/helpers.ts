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
import * as path from 'path';
import {Builder, By, Key, until, WebDriver, WebElement,} from 'selenium-webdriver';
import * as chrome from 'selenium-webdriver/chrome';

let driver: WebDriver | undefined;
let defaultServiceSet = false;

export async function getDriver(): Promise<WebDriver> {
  if (!driver) {
    if (!defaultServiceSet) {
      const chromedriverPath = path.join(
        getProjectRootPath(),
        'deps_build/chromedriver-linux64/chromedriver',
      );
      const service = new chrome.ServiceBuilder(chromedriverPath).build();
      chrome.setDefaultService(service);
      defaultServiceSet = true;
    }

    const options = new chrome.Options();
    options.addArguments(
      '--disable-gpu',
      '--window-size=1280x1024',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--enable-unsafe-swiftshader',
    );

    driver = new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .build();
  }
  return driver;
}

export async function quitDriver() {
  if (driver) {
    await driver.quit();
    driver = undefined;
  }
}

export const WINSCOPE_URL = 'http://localhost:8080';
export const REMOTE_TOOL_MOCK_URL = 'http://localhost:8081';

const DEFAULT_TIMEOUT_MS = 180000;
jasmine.DEFAULT_TIMEOUT_INTERVAL = DEFAULT_TIMEOUT_MS;

/**
 * Set jasmine and webdriver timeouts.
 *
 * @param defaultTimeoutMs Webdriver's timeout in ms.
 * @param jasmineTimeoutMs Jasmine's timeout in ms.
 */
export async function setTimeouts(defaultTimeoutMs: number) {
  const driver = await getDriver();
  await driver.manage().timeouts().implicitlyWait(defaultTimeoutMs);
  await checkServerIsUp('Winscope', WINSCOPE_URL);
  await driver.manage().window().maximize();
}


export async function waitFor(
  condition: () => Promise<boolean>,
  timeoutMs: number,
  message: string,
) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await condition()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${message} (timed out after ${timeoutMs}ms)`);
}


/**
 * Check that a server is up and running.
 *
 * @param name Server name.
 * @param url Server url.
 */
export async function checkServerIsUp(name: string, url: string) {
  try {
    const driver = await getDriver();
    await driver.get(url);
  } catch {
    fail(`${name} server (${url}) looks down. Did you start it?`);
  }
}

/**
 * Load a trace file and check that the expected viewer is displayed.
 *
 * @param fixturePath Path to trace file.
 * @param viewerTabTitle Title of the viewer tab to open.
 * @param viewerSelector Selector of the viewer component.
 */
export async function loadTraceAndCheckViewer(
  fixturePaths: string[],
  viewerTabTitle: string | undefined,
  viewerSelector: string,
  forceKeepLegacy = false,
) {
  await uploadFixture(...fixturePaths);
  await closeSnackBar();
  await clickViewTracesButton(forceKeepLegacy);
  await tryDismissUserGuide();
  if (viewerTabTitle) {
    await clickViewerTabButton(viewerTabTitle);
  }

  const driver = await getDriver();
  const viewerPresent =
    (await driver.findElements(By.css(viewerSelector))).length > 0;
  expect(viewerPresent).toBeTruthy();
}

/**
 * Load a bugreport file and check that the expected traces are loaded.
 *
 * @param defaulttimeMs Protractor's timeout in ms.
 */
export async function loadBugReport(defaulttimeMs: number) {
  await uploadFixture('bugreports/bugreport_stripped.zip');
  await checkHasLoadedTracesFromBugReport();
  expect(await areMessagesEmitted(defaulttimeMs)).toBeTruthy();
  await checkEmitsOldDataMessages();
  await closeSnackBar();
}

/**
 * Check that snack bar messages have been emitted.
 *
 * @param defaultTimeoutMs Protractor's timeout in ms.
 * @return A promise that resolves to true if messages have been emitted.
 */
export async function areMessagesEmitted(
  defaultTimeoutMs: number,
): Promise<boolean> {
  const driver = await getDriver();
  await driver.manage().timeouts().implicitlyWait(1000);
  const isPresent = (await driver.findElements(By.css('snack-bar'))).length > 0;
  await driver.manage().timeouts().implicitlyWait(defaultTimeoutMs);
  return isPresent;
}

/**
 * Click the "View traces" button.
 *
 * @param forceKeepLegacy Whether to check the "Keep legacy traces" checkbox.
 */
export async function clickViewTracesButton(forceKeepLegacy: boolean) {
  const driver = await getDriver();
  await waitFor(
    async () => {
      const elements = await driver.findElements(By.css('.load-btn'));
      return elements.length > 0;
    },
    30000,
    'View traces button failed to appear',
  );
  if (forceKeepLegacy) {
    const checkboxes = await driver.findElements(By.css('.keep-legacy-traces input'));
    if (checkboxes.length > 0) {
      const isChecked = await driver.executeScript('return arguments[0].checked', [
        checkboxes[0],
      ]);
      const isEnabled = await checkboxes[0].isEnabled();
      if (!isChecked && isEnabled) {
        await checkboxes[0].click();
      }
    }
  }
  const button = await driver.findElement(By.css('.load-btn'));
  await button.click();
}

/**
 * Click the "Clear all" button.
 */
export async function clickClearAllButton() {
  const driver = await getDriver();
  const button = await driver.findElement(By.css('.clear-all-btn'));
  await button.click();
  await driver.wait(
    until.stalenessOf(button),
    1000,
    'Clear all button failed to disappear',
  );
}

/**
 * Click the "Close" icon of the first uploaded file.
 */
export async function clickCloseIcon() {
  const driver = await getDriver();
  const buttons = await driver.findElements(By.css('.uploaded-files button'));
  await buttons[0].click();
}

/**
 * Click the "Download traces" button.
 */
export async function clickDownloadTracesButton() {
  const driver = await getDriver();
  const button = await driver.findElement(By.css('.save-button'));
  await button.click();
}

/**
 * Click the "Upload new" button.
 */
export async function clickUploadNewButton() {
  const driver = await getDriver();
  const button = await driver.findElement(By.css('.upload-new'));
  await button.click();
}

/**
 * Close the snack bar.
 */
export async function closeSnackBar() {
  const driver = await getDriver();
  await driver.manage().timeouts().implicitlyWait(1000);
  const closeButtons = await driver.findElements(
    By.css('.snack-bar-actions .close-button'),
  );
  if (closeButtons.length > 0) {
    await closeButtons[0].click();
    await waitFor(
      async () => {
        return (await driver.findElements(By.css('snack-bar'))).length === 0;
      },
      2000,
      'SnackBar failed to close',
    );
  }
}

/**
 * Try to dismiss the user guide.
 */
export async function tryDismissUserGuide() {
  const driver = await getDriver();
  const closeButtons = await driver.findElements(
    By.css('user-guide .btn-close'),
  );
  if (closeButtons.length > 0) {
    await closeButtons[0].click();
    await waitFor(
      async () => {
        return (await driver.findElements(By.css('user-guide'))).length === 0;
      },
      2000,
      'UserGuide failed to close',
    );
  }
}

/**
 * Click the tab button of a viewer.
 *
 * @param title The title of the tab to click.
 */
export async function clickViewerTabButton(title: string) {
  const driver = await getDriver();
  await driver.wait(
    until.elementLocated(By.css('trace-view')),
    20000,
    'Viewers failed to load',
  );
  const tabs = await driver.findElements(By.css('trace-view .tab'));
  for (const tab of tabs) {
    const tabTitle = await tab.getText();
    if (tabTitle.includes(title)) {
      await tab.click();
      return;
    }
  }
  throw new Error(`could not find tab corresponding to ${title}`);
}

/**
 * Check that the timeline trace selector contains the expected trace icon and color.
 *
 * @param trace The trace to check for.
 */
export async function checkTimelineTraceSelector(trace: {
  icon: string;
  color: string;
}) {
  const driver = await getDriver();
  const traceSelector = await driver.findElement(By.css('#trace-selector'));
  const text = await traceSelector.getText();
  expect(text).toContain(trace.icon);

  const icons = await driver.findElements(By.css('.shown-selection .mat-icon'));
  const iconColors: string[] = [];
  for (const icon of icons) {
    iconColors.push(await icon.getCssValue('color'));
  }
  expect(
    iconColors.some((iconColor) => iconColor === trace.color),
  ).toBeTruthy();
}

/**
 * Check that the initial real timestamp is displayed correctly.
 *
 * @param timestamp The expected timestamp.
 */
export async function checkInitialRealTimestamp(timestamp: string) {
  await changeRealTimestampInWinscope(timestamp);
  await checkWinscopeRealTimestamp(timestamp.slice(12));
  const driver = await getDriver();
  const prevEntryButton = await driver.findElement(
    By.css('#prev_entry_button'),
  );
  const isDisabled = await prevEntryButton.getAttribute('disabled');
  expect(isDisabled).toBe('true');
}

/**
 * Check that the final real timestamp is displayed correctly.
 *
 * @param timestamp The expected timestamp.
 */
export async function checkFinalRealTimestamp(timestamp: string) {
  await changeRealTimestampInWinscope(timestamp);
  await checkWinscopeRealTimestamp(timestamp.slice(12));
  await checkNextEntryButtonDisabled();
}

/**
 * Check that the final real timestamp is displayed correctly based on
 * ns final timestamp.
 *
 * @param timestamp The expected timestamp.
 */
export async function checkFinalNsTimestamp(ns: string, real: string) {
  await changeNsTimestampInWinscope(ns);
  await checkWinscopeRealTimestamp(real);
  await checkNextEntryButtonDisabled();
}

async function checkNextEntryButtonDisabled() {
  const driver = await getDriver();
  const nextEntryButton = await driver.findElement(
    By.css('#next_entry_button'),
  );
  const isDisabled = await nextEntryButton.getAttribute('disabled');
  expect(isDisabled).toBe('true');
}

/**
 * Check that the real timestamp is displayed correctly in Winscope.
 *
 * @param timestamp The expected timestamp.
 */
export async function checkWinscopeRealTimestamp(timestamp: string) {
  const driver = await getDriver();
  await driver.wait(
    async () => {
      const value = await getWinscopeRealTimestamp();
      return value === timestamp;
    },
    3000,
    `Expected real timestamp to equal '${timestamp}'`,
  );
}

export async function getWinscopeRealTimestamp(): Promise<string | undefined> {
  const driver = await getDriver();
  const inputElement = await driver.findElement(
    By.css('input[name="humanTimeInput"]'),
  );
  return await inputElement.getAttribute('value');
}

/**
 * Change the real timestamp in Winscope.
 *
 * @param newTimestamp The new timestamp.
 */
export async function changeRealTimestampInWinscope(newTimestamp: string) {
  await updateInputField('', 'humanTimeInput', newTimestamp);
}

/**
 * Check that the ns timestamp is displayed correctly in Winscope.
 *
 * @param newTimestamp The expected timestamp.
 */
export async function checkWinscopeNsTimestamp(newTimestamp: string) {
  const driver = await getDriver();
  const inputElement = await driver.findElement(
    By.css('input[name="nsTimeInput"]'),
  );
  const valueWithNsSuffix = await inputElement.getAttribute('value');
  expect(valueWithNsSuffix).toEqual(newTimestamp + ' ns');
}

/**
 * Change the ns timestamp in Winscope.
 *
 * @param newTimestamp The new timestamp.
 */
export async function changeNsTimestampInWinscope(newTimestamp: string) {
  await updateInputField('', 'nsTimeInput', newTimestamp);
}

/**
 * Filter the hierarchy view.
 *
 * @param viewer The viewer to filter.
 * @param filterString The string to filter by.
 */
export async function filterHierarchy(viewer: string, filterString: string) {
  await updateInputField(
    `${viewer} hierarchy-view .title-section`,
    'filter',
    filterString,
  );
}

/**
 * Update an input field.
 *
 * @param inputFieldSelector The selector of the input field.
 * @param inputFieldName The name of the input field.
 * @param newInput The new input.
 */
export async function updateInputField(
  inputFieldSelector: string,
  inputFieldName: string,
  newInput: string,
) {
  const driver = await getDriver();
  const inputElement = await driver.findElement(
    By.css(`${inputFieldSelector} input[name="${inputFieldName}"]`),
  );
  const inputStringStep1 = newInput.slice(0, -1);
  const inputStringStep2 = newInput.slice(-1) + '\r\n';
  const script = `document.querySelector("${inputFieldSelector} input[name=\\"${inputFieldName}\\"]").value = "${inputStringStep1}"`;
  await driver.executeScript(script);
  await inputElement.sendKeys(inputStringStep2);
}

/**
 * Select an item in the hierarchy view.
 *
 * @param viewer The viewer to select the item in.
 * @param itemName The name of the item to select.
 */
export async function selectItemInHierarchy(viewer: string, itemName: string) {
  const driver = await getDriver();
  const nodes = await driver.findElements(
    By.css(`${viewer} hierarchy-view .node`),
  );
  for (const node of nodes) {
    const id = await node.getAttribute('id');
    if (id && id.includes(itemName)) {
      const desc = await node.findElement(By.css('.description'));
      await desc.click();
      return;
    }
  }
  throw new Error(`could not find item matching ${itemName} in hierarchy`);
}

/**
 * Apply a state to the hierarchy options.
 *
 * @param viewerSelector The selector of the viewer.
 * @param shouldEnable Whether the options should be enabled or disabled.
 */
export async function applyStateToHierarchyOptions(
  viewerSelector: string,
  shouldEnable: boolean,
  optionsToToggle?: string[],
) {
  const driver = await getDriver();
  const options = await driver.findElements(
    By.css(`${viewerSelector} hierarchy-view .view-controls .user-option`),
  );
  for (const option of options) {
    if (
      optionsToToggle &&
      !optionsToToggle.includes((await option.getText()).trim())
    ) {
      continue;
    }
    const className = await option.getAttribute('class');
    const isEnabled = !(className && className.includes('not-enabled'));
    if (shouldEnable && !isEnabled) {
      await option.click();
    } else if (!shouldEnable && isEnabled) {
      await option.click();
    }
  }
}

/**
 * Check that an item in the properties tree has the expected text by name.
 *
 * @param viewer The viewer to check the item in.
 * @param itemName The name of the item to check.
 * @param expectedText The expected text of the item.
 */
export async function checkItemInPropertiesTreeByName(
  viewer: string,
  itemName: string,
  expectedText: string,
  propertiesSelector = '.properties-view',
  checkWithScrolling = true,
) {
  await checkItemInPropertiesTreeBySelector(
    `${viewer} ${propertiesSelector}`,
    `#node${itemName}`,
    expectedText,
    checkWithScrolling,
  );
}

/**
 * Check that an item in the properties tree has the expected text by index.
 *
 * @param propertiesSelector The properties element to check the item in.
 * @param nodeIndex The index of the node to check.
 * @param expectedText The expected text of the item.
 */
export async function checkItemInPropertiesTreeByIndex(
  viewer: string,
  itemIndex: number,
  expectedText: string,
  propertiesSelector = '.properties-view',
  checkWithScrolling = true,
) {
  await checkItemInPropertiesTreeBySelector(
    `${viewer} ${propertiesSelector}`,
    `[item-id="${itemIndex}"]`,
    expectedText,
    checkWithScrolling,
  );
}

/**
 * Check that an item in the properties tree has the expected text.
 *
 * @param propertiesSelector The properties element to check the item in.
 * @param nodeSelector The selector of the node to check.
 * @param expectedText The expected text of the item.
 */
async function checkItemInPropertiesTreeBySelector(
  propertiesSelector: string,
  nodeSelector: string,
  expectedText: string,
  checkWithScrolling = true,
) {
  const driver = await getDriver();
  const cssSelector = `${propertiesSelector} ${nodeSelector} .node-property`;

  const isPresent = async () =>
    (await driver.findElements(By.css(cssSelector))).length > 0;

  if (!(await isPresent()) && checkWithScrolling) {
    const scrollEl = `${propertiesSelector} .tree-scroll`;
    await scrollUp(scrollEl);
    while (!(await isPresent())) {
      await scrollDown(scrollEl);
    }
  }

  const node = await driver.findElement(By.css(cssSelector));
  const text = await node.getText();
  expect(text).toEqual(expectedText);
}

/**
 * Check that a rect label has the expected text.
 *
 * @param viewer The viewer to check the label in.
 * @param expectedLabel The expected text of the label.
 */
export async function checkRectLabel(viewer: string, expectedLabel: string) {
  const driver = await getDriver();
  const labels = await driver.findElements(
    By.css(`${viewer} rects-view .rect-label`),
  );
  let foundLabel: WebElement | undefined;
  for (const label of labels) {
    const text = await label.getText();
    if (text.includes(expectedLabel)) {
      foundLabel = label;
      break;
    }
  }
  expect(foundLabel).toBeTruthy();
}

/**
 * Check that the scroll is present.
 *
 * @param viewerSelector The selector of the viewer.
 */
export async function checkScrollPresent(viewerSelector: string) {
  const driver = await getDriver();
  await driver.wait(
    async () => {
      const scrollIsPresent =
        (await driver.findElements(By.css(`${viewerSelector} .scroll`)))
          .length > 0;
      const placeholderPresent =
        (await driver.findElements(By.css(`${viewerSelector} .fetching-data`)))
          .length > 0;
      return scrollIsPresent && !placeholderPresent;
    },
    5000,
    'Fetching data timeout',
  );
}

/**
 * Check that the total number of scroll entries is correct.
 *
 * @param viewerSelector The selector of the viewer.
 * @param numberOfEntries The expected number of entries.
 */
export async function checkTotalScrollEntries(
  viewerSelector: string,
  numberOfEntries: number,
  hasLastEntryButton = false,
) {
  const driver = await getDriver();
  const viewportSelector = `${viewerSelector} .scroll`;
  const viewport = await driver.findElement(By.css(viewportSelector));
  if (await isScrollable(viewport)) {
    await scrollUp(viewportSelector);
    if (hasLastEntryButton) {
      await tryGoToLastEntryByButton(viewerSelector);
    }
    let lastId: string | undefined;
    let lastScrollEntryItemId = await getLastScrollEntryItemId(viewerSelector);
    while (lastId !== lastScrollEntryItemId) {
      lastId = lastScrollEntryItemId;
      await viewport.sendKeys(Key.END);
      await new Promise((resolve) => setTimeout(resolve, 500));
      lastScrollEntryItemId = await getLastScrollEntryItemId(viewerSelector);
    }
  }
  const lastId = await getLastScrollEntryItemId(viewerSelector);
  expect(lastId).toEqual(`${numberOfEntries - 1}`);
}

async function tryGoToLastEntryByButton(viewerSelector: string) {
  const driver = await getDriver();
  let parent = viewerSelector;
  const menuTriggers = await driver.findElements(
    By.css(`${viewerSelector} .time-controls-trigger`),
  );
  if (menuTriggers.length > 0) {
    await driver.actions().mouseMove(menuTriggers[0]).perform();
    parent = '.time-controls-menu';
  }

  const lastEntryButtons = await driver.findElements(
    By.css(`${parent} .go-to-last-entry`),
  );
  if (lastEntryButtons.length > 0) {
    await lastEntryButtons[0].click();
  }
}

/**
 * Get the item id of the last scroll entry.
 *
 * @param viewerSelector The selector of the viewer.
 * @return The item id of the last scroll entry.
 */
export async function getLastScrollEntryItemId(
  viewerSelector: string,
): Promise<string> {
  const driver = await getDriver();
  await driver.sleep(200);
  const entries = await driver.findElements(
    By.css(`${viewerSelector} .scroll .entry`),
  );
  return await entries[entries.length - 1].getAttribute('item-id');
}

/**
 * Check that the select filter works correctly.
 *
 * @param viewerSelector The selector of the viewer.
 * @param filterSelector The selector of the filter.
 * @param options The options to select.
 * @param expectedFilteredEntries The expected number of filtered entries.
 * @param totalEntries The total number of entries.
 */
export async function checkSelectFilter(
  viewerSelector: string,
  filterSelector: string,
  options: string[],
  expectedFilteredEntries: number,
  totalEntries: number,
  hasLastEntryButton: boolean,
) {
  await toggleSelectFilterOptions(viewerSelector, filterSelector, options);
  await new Promise((resolve) => setTimeout(resolve, 500));
  await checkTotalScrollEntries(
    viewerSelector,
    expectedFilteredEntries,
    hasLastEntryButton,
  );

  await toggleSelectFilterOptions(viewerSelector, filterSelector, options);
  await checkTotalScrollEntries(
    viewerSelector,
    totalEntries,
    hasLastEntryButton,
  );
}

/**
 * Scroll up on a given viewport and wait for a hidden element to be shown.
 *
 * @param viewportEl Viewport selector to apply scroll.
 * @param hiddenEl Element selector for element that should be shown after scroll.
 */
async function scrollUp(viewportEl: string, hiddenEl?: string) {
  const driver = await getDriver();
  const viewport = await driver.findElement(By.css(viewportEl));
  if (await isScrollable(viewport)) {
    await viewport.sendKeys(Key.PAGE_UP);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (hiddenEl) {
    await waitForElement(hiddenEl);
  }
}

/**
 * Scroll down on a given viewport and wait for a hidden element to be shown.
 *
 * @param viewportEl Viewport selector to apply scroll.
 * @param hiddenEl Element selector for element that should be shown after scroll.
 */
export async function scrollDown(viewportEl: string, hiddenEl?: string) {
  const driver = await getDriver();
  const viewport = await driver.findElement(By.css(viewportEl));
  if (await isScrollable(viewport)) {
    await viewport.sendKeys(Key.PAGE_DOWN);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (hiddenEl) {
    await waitForElement(hiddenEl);
  }
}

async function isScrollable(viewport: WebElement): Promise<boolean> {
  const scrollHeight = Number(await viewport.getAttribute('scrollHeight'));
  const clientHeight = Number(await viewport.getAttribute('clientHeight'));
  return scrollHeight > clientHeight;
}

/**
 * Collapse additional properties.
 *
 * @param viewerSelector The selector of the viewer.
 */
export async function collapseAdditionalProperties(viewerSelector: string) {
  const driver = await getDriver();
  const collapseAdditionalProperties = await driver.findElement(
    By.css(
      `${viewerSelector} ime-additional-properties collapsible-section-title button`,
    ),
  );
  await collapseAdditionalProperties.click();
}

/**
 * Wait for element to be shown.
 *
 * @param selector Selector of element to be shown.
 */
export async function waitForElement(selector: string) {
  const driver = await getDriver();
  await driver.wait(
    until.elementLocated(By.css(selector)),
    5000,
    `${selector} not found`,
  );
}

/**
 * Upload a fixture file.
 *
 * @param paths The paths to the fixture files.
 */
export async function uploadFixture(...paths: string[]) {
  const driver = await getDriver();
  const inputFile = await driver.findElement(By.css('input[type="file"]'));

  // Clear any previously uploaded files
  await driver.executeScript('arguments[0].value = ""', inputFile);

  // Uploading multiple files is not properly supported but
  // chrome handles file paths joined with new lines
  await inputFile.sendKeys(paths.map((it) => getFixturePath(it)).join('\n'));
}

/**
 * Get the path to a fixture file.
 *
 * @param filename The name of the fixture file.
 * @return The path to the fixture file.
 */
export function getFixturePath(filename: string): string {
  if (path.isAbsolute(filename)) {
    return filename;
  }
  return path.join(getProjectRootPath(), 'src/test/fixtures', filename);
}

/**
 * Get the path to the project root.
 *
 * @return The path to the project root.
 */
export function getProjectRootPath(): string {
  let root = __dirname;
  while (path.basename(root) !== 'winscope') {
    root = path.dirname(root);
  }
  return root;
}

async function checkHasLoadedTracesFromBugReport() {
  const driver = await getDriver();
  const text = await driver.findElement(By.css('.uploaded-files')).getText();
  expect(text).toContain('Window Manager');
  expect(text).toContain('Surface Flinger');
  expect(text).toContain('Transactions');
  expect(text).toContain('Transitions');

  // Should be merged into a single Transitions trace
  expect(text).not.toContain('WM Transitions');
  expect(text).not.toContain('Shell Transitions');

  expect(text).toContain('layers_trace_from_transactions.winscope');
  expect(text).toContain('transactions_trace.winscope');
  expect(text).toContain('wm_transition_trace.winscope');
  expect(text).toContain('shell_transition_trace.winscope');
  expect(text).toContain('window_CRITICAL.proto');

  // discards some traces due to old data
  expect(text).not.toContain('ProtoLog');
  expect(text).not.toContain('IME Service');
  expect(text).not.toContain('IME system_server');
  expect(text).not.toContain('IME Clients');
  expect(text).not.toContain('wm_log.winscope');
  expect(text).not.toContain('ime_trace_service.winscope');
  expect(text).not.toContain('ime_trace_managerservice.winscope');
  expect(text).not.toContain('wm_trace.winscope');
  expect(text).not.toContain('ime_trace_clients.winscope');
}

async function checkEmitsOldDataMessages() {
  const driver = await getDriver();
  const text = await driver.findElement(By.css('snack-bar')).getText();
  expect(text).toContain('discarded because data is old');
}

async function toggleSelectFilterOptions(
  viewerSelector: string,
  filterSelector: string,
  options: string[],
) {
  const driver = await getDriver();
  await (
    await driver.findElement(
      By.css(
        `${viewerSelector} .headers ${filterSelector} .mat-mdc-select-trigger`,
      ),
    )
  ).click();
  const optionElements = await driver.findElements(
    By.css('.mat-mdc-select-panel .option'),
  );
  const firstOption = optionElements[0];
  await driver.wait(
    async () => {
      const text = await firstOption.getText();
      return text.trim().length > 0;
    },
    5000,
    'Select filter options text did not load',
  );
  for (const optionEl of optionElements) {
    const optionText = (await optionEl.getText())
      .trim()
      .replace(/[\u200B-\u200D\uFEFF]/g, '');
    if (options.some((option) => optionText === option)) {
      await optionEl.click();
      options = options.filter((option) => option !== optionText);
      if (options.length === 0) {
        break;
      }
    }
  }
  const backdrop = await driver.findElement(By.css('.cdk-overlay-backdrop'));
  await driver.actions().mouseMove(backdrop, {x: 0, y: 0}).click().perform();
}

afterAll(async () => {
  await quitDriver();
});

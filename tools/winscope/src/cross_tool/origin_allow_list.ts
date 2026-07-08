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

import {globalConfig, GlobalConfig} from '@compat/global_config';

const LOCALHOST_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

const ALLOW_LIST_PROD: RegExp[] = [

  new RegExp('^https://([^\\/]*\\.)*google\\.com(:\\d+)?$'),
  new RegExp('^https://([^\\/]*\\.)*perfetto\\.dev(:\\d+)?$'),


];

const ALLOW_LIST_DEV: RegExp[] = [
  ...ALLOW_LIST_PROD,
  new RegExp('^(http|https)://localhost(:\\d+)?$'),  // remote tool mock (any
                                                     // port in dev)
  new RegExp(
      '^https://localhost([^\\/]*\\.)*google\\.com(:\\d+)?$'),  // local apps
  // local apps
];

const EXPECTED_DENY_LIST_DEV: RegExp[] = [
  new RegExp('^(http|https)://localhost:9879$'),  // Winscope tool
];

const EXPECTED_DENY_LIST_KARMA_TEST: RegExp[] = [
  new RegExp('^(http|https)://localhost:9876$'),  // Karma test environment
  new RegExp('^(http|https)://localhost:9877$'),  // Karma test environment
];

const IFRAME_PARENT_ALLOW_LIST_PROD: RegExp[] = [
  /https:\/\/winscope.android.com/,
  /https:\/\/winscope.android.com/,
  /https:\/\/winscope.android.com/,
  /https:\/\/[a-z0-9]+\.proxy\.googlers\.com/,
];

const IFRAME_PARENT_ALLOW_LIST_DEV: RegExp[] = [
  /https:\/\/[a-z0-9]+\.proxy\.googlers\.com/,
];

const TIMESTAMP_SYNC_ALLOW_LIST_PROD: RegExp[] = [
  new RegExp('^https://winscope.android.com/$'),

  new RegExp('^https://([^\\/]*\\.)*google\\.com(:\\d+)?$'),

];

const TIMESTAMP_SYNC_ALLOW_LIST_DEV: RegExp[] = [
  ...TIMESTAMP_SYNC_ALLOW_LIST_PROD,
  new RegExp('^(http|https)://localhost(:\\d+)?$'),  // remote tool mock (any
                                                     // port in dev)
];

/**
 * Options for checking if origin is allowed for cross-tool communication.
 */
export interface IsAllowedOptions {
  allowLocalhost?: boolean;
  allowExtension?: boolean;
}

/**
 * Checks if origin is allowed for cross-tool communication.
 *
 * @param originUrl The url to check.
 * @param mode What mode the app environment is in - included as a function
 *     parameter
 * for testing purposes.
 */
export function isAllowed(
    originUrl: string,
    config = globalConfig,
    options: IsAllowedOptions = {},
    ): boolean {
  if (options.allowLocalhost) {
    try {
      const url = new URL(originUrl);
      if (LOCALHOST_HOSTNAMES.includes(url.hostname)) {
        return true;
      }
    } catch (_) {
      // fallback if originUrl is not a complete/valid URL
    }
  }

  if (options.allowExtension) {
    if (originUrl === 'chrome-extension://mbbaofdfoekifkfpgehgffcpagbbjkmj') {
      return true;
    }
  }

  const list = getAllowList(config);

  for (const regex of list) {
    if (regex.test(originUrl)) {
      return true;
    }
  }

  return false;
}

/**
 * Checks if origin is expected to be unauthorized. Used to determine whether to
 * warn about the received message in console.
 *
 * @param originUrl The url to check.
 * @param mode What mode the app environment is in - included as a function
 *     parameter
 * for testing purposes.
 */
export function isUnauthorizedOriginExpected(
    originUrl: string,
    config = globalConfig,
    ): boolean {
  const list = getExpectedDenyList(config);

  for (const regex of list) {
    if (regex.test(originUrl)) {
      return true;
    }
  }

  return false;
}

/**
 * Checks if origin is an allowed iframe parent.
 *
 * @param originUrl The url to check.
 * @param mode What mode the app environment is in - included as a function
 *     parameter
 * for testing purposes.
 */
export function isAllowedIframeParentOrigin(
    originUrl: string,
    config = globalConfig,
    ): boolean {
  const allowList = config.isProdMode() ? IFRAME_PARENT_ALLOW_LIST_PROD :
                                          IFRAME_PARENT_ALLOW_LIST_DEV;
  return allowList.some((regex) => regex.test(originUrl));
}

/**
 * Checks if origin is allowed timestamp sync.
 *
 * @param originUrl The url to check.
 * @param mode What mode the app environment is in - included as a function
 *     parameter
 * for testing purposes.
 */
export function isOriginAllowedTimestampSync(
    originUrl: string,
    config = globalConfig,
    ): boolean {
  const allowList = config.isProdMode() ? TIMESTAMP_SYNC_ALLOW_LIST_PROD :
                                          TIMESTAMP_SYNC_ALLOW_LIST_DEV;
  return allowList.some((regex) => regex.test(originUrl));
}

function getAllowList(config: GlobalConfig): RegExp[] {
  return config.isProdMode() ? ALLOW_LIST_PROD : ALLOW_LIST_DEV;
}

function getExpectedDenyList(config: GlobalConfig): RegExp[] {
  if (config.isDevMode()) {
    return EXPECTED_DENY_LIST_DEV;
  }
  if (config.isTestMode()) {
    return EXPECTED_DENY_LIST_KARMA_TEST;
  }
  return [];
}

export const originAllowList = {
  isAllowed,
  isAllowedIframeParentOrigin,
};

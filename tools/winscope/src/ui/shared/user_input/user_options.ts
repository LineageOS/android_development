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

import {Chip, VISIBLE_CHIP} from './chip';

/**
 * An interface for a user options.
 */
export declare interface UserOptions {
  [key: string]: UserOption;
}

/**
 * An interface for a user option.
 */
export declare interface UserOption {
  name: string;
  enabled: boolean;
  tooltip?: string;
  isUnavailable?: boolean;
  chip?: Chip;
  icon?: string;
}

export function makeShowDiffOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Show diff',
    enabled,
    isUnavailable: false,
  };
  return option;
}

export function makeShowOnlyVisibleOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Show only',
    chip: VISIBLE_CHIP,
    enabled,
  };
  return option;
}

export function makeSimplifyNamesOption(enabled = true): UserOption {
  const option: UserOption = {
    name: 'Simplify names',
    enabled,
  };
  return option;
}

export function makeFlatOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Flat',
    enabled,
  };
  return option;
}

export function makeIgnoreRectShowStateOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Ignore',
    icon: 'visibility',
    enabled,
  };
  return option;
}

export function makeShowDefaultsOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Show defaults',
    enabled,
    tooltip: `If checked, shows the value of all properties.
Otherwise, hides all properties whose value is
the default for its data type.`,
  };
  return option;
}

export function makeKeyNavigationOption(enabled = false): UserOption {
  const option: UserOption = {
    name: 'Use key nav',
    enabled,
    tooltip:
        'If enabled, use L/R arrow keys to navigate the hierarchy. Press Enter to enable, press Esc to disable.',
  };
  return option;
}

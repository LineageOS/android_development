/*
 * Copyright (C) 2020 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * A class that represents a chip.
 */
export declare interface Chip {
  short: string;
  long: string;
  type: string;
}

/**
 * A chip that indicates that a layer is visible.
 */
export const VISIBLE_CHIP: Chip = {
  short: 'V',
  long: 'visible',
  type: 'default'
};

/**
 * A chip that indicates that a layer is relative Z-ordered to another surface.
 */
export const RELATIVE_Z_CHIP: Chip = {
  short: 'RelZ',
  long: 'Is relative Z-ordered to another surface',
  type: 'warn',
};

/**
 * A chip that indicates that a layer is relative Z-ordered to another surface.
 */
export const RELATIVE_Z_PARENT_CHIP: Chip = {
  short: 'RelZParent',
  long: 'Something is relative Z-ordered to this surface',
  type: 'warn',
};

/**
 * A chip that indicates that a layer is missing from the trace.
 */
export const MISSING_LAYER: Chip = {
  short: 'MissingLayer',
  long:
      'This layer was referenced from the parent, but not present in the trace',
  type: 'error',
};

/**
 * A chip that indicates that a layer was composed on the GPU.
 */
export const GPU_CHIP: Chip = {
  short: 'GPU',
  long: 'This layer was composed on the GPU',
  type: 'gpu',
};

/**
 * A chip that indicates that a layer was composed by Hardware Composer.
 */
export const HWC_CHIP: Chip = {
  short: 'HWC',
  long: 'This layer was composed by Hardware Composer',
  type: 'hwc',
};

/**
 * A chip that indicates that multiple layers present with this layer's id.
 */
export const DUPLICATE_CHIP: Chip = {
  short: 'Duplicate',
  long: 'Multiple layers present with this layer\'s id',
  type: 'warn',
};

/**
 * A chip that indicates that a layer is relative Z-ordered to another surface,
 * but RelZParent is missing from hierarchy.
 */
export const MISSING_Z_PARENT_CHIP: Chip = {
  short: 'MissingZParent',
  long:
      'Is relative Z-ordered to another surface, but RelZParent is missing from hierarchy',
  type: 'zParent',
};

/**
 * A chip that indicates that a layer is hidden by policy.
 */
export const HIDDEN_BY_POLICY_CHIP: Chip = {
  short: 'H',
  long: 'Is hidden by policy',
  type: 'hidden',
};

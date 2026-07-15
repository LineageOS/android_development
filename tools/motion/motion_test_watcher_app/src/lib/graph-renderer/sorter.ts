/*
 * Copyright 2026 Google LLC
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

interface SortItem {
  original: string;
  isNum: boolean;
  numVal: number;
  isBool: boolean;
  boolVal: string;
}

/**
 * Sorts values using a strict natural order by type.
 * Order: Numbers (numeric) -> Booleans (false then true) -> Strings (alphabetical).
 * Optimizes performance by reducing parsing operations from O(N log N) to O(N).
 * Employs explicit comparison operators to prevent NaN returns on identical infinities.
 */
export function sortCategoricalValues(values: string[]): void {
  const items: SortItem[] = values.map((val) => {
    const trimmed = val.trim();
    const num = trimmed !== '' ? Number(val) : NaN;
    const isNumeric = !isNaN(num);
    const lower = val.toLowerCase();
    const isBoolean = lower === 'true' || lower === 'false';

    return {
      original: val,
      isNum: isNumeric,
      numVal: isNumeric ? num : 0,
      isBool: isBoolean,
      boolVal: isBoolean ? lower : '',
    };
  });

  items.sort((a, b) => {
    // Group Numbers
    if (a.isNum && b.isNum) {
      if (a.numVal === b.numVal) return 0;
      return a.numVal < b.numVal ? -1 : 1;
    }
    if (a.isNum) return -1;
    if (b.isNum) return 1;

    // Group Booleans
    if (a.isBool && b.isBool) {
      if (a.boolVal === b.boolVal) return 0;
      return a.boolVal === 'false' ? -1 : 1; // false before true
    }
    if (a.isBool) return -1;
    if (b.isBool) return 1;

    // Default: Alphabetical Strings
    return a.original.localeCompare(b.original);
  });

  for (let i = 0; i < values.length; i++) {
    values[i] = items[i].original;
  }
}

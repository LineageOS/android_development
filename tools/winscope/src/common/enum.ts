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

/**
 * Converts an enum to a map of the enum's numeric values to its key names as
 * strings.
 *
 * @param enumMap The enum to convert.
 * @return The string map.
 */
export function convertEnumToStringMap(
    enumMap: {[key: number]: string},
): {[key: number]: string} {
  return Object
      .entries(
          enumMap,
          )
      .reduce<{[key: number]: string}>(
          (acc, [key, value]) => {
            const num = Number(key);
            if (!isNaN(num) && typeof value === 'string') {
              acc[num] = value;
            }
            return acc;
          },
          {},
      );
}

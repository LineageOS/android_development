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

import {convertEnumToStringMap} from './enum';

describe('enum.ts', () => {
  enum NumericEnum {
    FIRST = 1,
    SECOND = 2,
  }

  enum StringEnum {
    A = 'VALUE_A',
    B = 'VALUE_B',
  }

  it('convertEnumToStringMap converts numeric TS enums', () => {
    const map = convertEnumToStringMap(NumericEnum);
    expect(map).toEqual({
      1: 'FIRST',
      2: 'SECOND',
    });
  });

  it('convertEnumToStringMap ignores string enums / non-numeric keys', () => {
    const map = convertEnumToStringMap(StringEnum);
    expect(map).toEqual({});
  });
});

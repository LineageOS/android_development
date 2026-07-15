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

import { sortCategoricalValues } from './sorter';

describe('sortCategoricalValues', () => {
  it('should sort strings alphabetically', () => {
    const values = ['top', 'bottom', 'center'];
    sortCategoricalValues(values);
    expect(values).toEqual(['bottom', 'center', 'top']);
  });

  it('should group by natural order: Numbers -> Booleans -> Strings', () => {
    const values = ['VISIBLE', 'false', '10', 'true', 'GONE', '0', '5'];
    sortCategoricalValues(values);
    // Numbers: 0, 5, 10
    // Booleans: false, true
    // Strings: GONE, VISIBLE
    expect(values).toEqual(['0', '5', '10', 'false', 'true', 'GONE', 'VISIBLE']);
  });

  it('should handle negative numbers correctly within the number group', () => {
    const values = ['10', '-5', '0'];
    sortCategoricalValues(values);
    expect(values).toEqual(['-5', '0', '10']);
  });

  it('should sort booleans with false before true', () => {
    const values = ['true', 'false'];
    sortCategoricalValues(values);
    expect(values).toEqual(['false', 'true']);
  });

  it('should stably handle duplicate booleans and equal values to satisfy comparator contract', () => {
    const values = ['true', 'false', 'true', 'false'];
    sortCategoricalValues(values);
    expect(values).toEqual(['false', 'false', 'true', 'true']);
  });

  it('should handle floating-point numbers correctly within the number group', () => {
    const values = ['1.5', '0.2', '1'];
    sortCategoricalValues(values);
    expect(values).toEqual(['0.2', '1', '1.5']);
  });

  it('should stably handle duplicate numbers', () => {
    const values = ['5', '10', '5'];
    sortCategoricalValues(values);
    expect(values).toEqual(['5', '5', '10']);
  });

  it('should not treat empty or whitespace-only strings as numbers', () => {
    const values = ['visible', '', '5', '   '];
    sortCategoricalValues(values);
    // Numbers first: '5'
    // Then default alphabetical: '', '   ', 'visible'
    expect(values).toEqual(['5', '', '   ', 'visible']);
  });

  it('should stably handle duplicate text strings', () => {
    const values = ['center', 'top', 'center'];
    sortCategoricalValues(values);
    expect(values).toEqual(['center', 'center', 'top']);
  });

  it('should strictly sort numbers numerically before booleans and strings, even when fully interleaved with negative and float values', () => {
    const values = ['z', 'true', '10', '0.5', 'false', '-2', 'a'];
    sortCategoricalValues(values);
    // Numbers first: -2, 0.5, 10
    // Then booleans: false, true
    // Then alphabetical strings: a, z
    expect(values).toEqual(['-2', '0.5', '10', 'false', 'true', 'a', 'z']);
  });

  it('should support case-insensitive boolean sorting (e.g. True, FALSE)', () => {
    const values = ['True', 'FALSE', 'true', 'false'];
    sortCategoricalValues(values);
    // All Falses before Trues, keeping original casing/stability for identical values
    expect(values).toEqual(['FALSE', 'false', 'True', 'true']);
  });

  it('should naturally sort octal, hexadecimal, and Infinity numeric strings according to JS Number contract', () => {
    const values = ['0x10', '2', '0x0A', '-Infinity', 'Infinity'];
    sortCategoricalValues(values);
    // -Infinity (-inf) -> 2 (2) -> 0x0A (10) -> 0x10 (16) -> Infinity (inf)
    expect(values).toEqual(['-Infinity', '2', '0x0A', '0x10', 'Infinity']);
  });

  it('should stably handle duplicate positive and negative Infinities without returning NaN', () => {
    const values = ['Infinity', '-Infinity', 'Infinity', '-Infinity', '10'];
    sortCategoricalValues(values);
    expect(values).toEqual(['-Infinity', '-Infinity', '10', 'Infinity', 'Infinity']);
  });
});

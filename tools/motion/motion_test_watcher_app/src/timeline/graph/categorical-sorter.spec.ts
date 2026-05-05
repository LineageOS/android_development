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

import { sortCategoricalValues } from './categorical-sorter';

describe('sortCategoricalValues', () => {
  it('should sort values alphabetically', () => {
    const values = ['top', 'bottom', 'center'];
    sortCategoricalValues(values);
    expect(values).toEqual(['bottom', 'center', 'top']);
  });

  it('should sort visibility states alphabetically', () => {
    const values = ['visible', 'gone', 'invisible'];
    sortCategoricalValues(values);
    expect(values).toEqual(['gone', 'invisible', 'visible']);
  });

  it('should sort directional states alphabetically', () => {
    const values = ['up', 'down', 'left', 'right'];
    sortCategoricalValues(values);
    expect(values).toEqual(['down', 'left', 'right', 'up']);
  });

  it('should handle expansion states alphabetically', () => {
    const values = ['expanded', 'collapsed'];
    sortCategoricalValues(values);
    expect(values).toEqual(['collapsed', 'expanded']);
  });
});

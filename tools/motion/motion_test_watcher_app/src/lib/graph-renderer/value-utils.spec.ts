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

import { isNotFound, isValueDefined, isValueEqual, isLabelEqual, formatValue } from './value-utils';

describe('Graph Renderer Value Utils', () => {
  describe('isNotFound', () => {
    it('should identify not_found object structures', () => {
      expect(isNotFound({ type: 'not_found' })).toBeTrue();
      expect(isNotFound(null)).toBeFalse();
      expect(isNotFound(undefined)).toBeFalse();
      expect(isNotFound(10)).toBeFalse();
    });
  });

  describe('isValueDefined', () => {
    it('should return false for missing, undefined, and NaN values', () => {
      expect(isValueDefined(null)).toBeFalse();
      expect(isValueDefined(undefined)).toBeFalse();
      expect(isValueDefined(NaN)).toBeFalse();
      expect(isValueDefined('NaN')).toBeFalse();
      expect(isValueDefined('undefined')).toBeFalse();
      expect(isValueDefined({ type: 'not_found' })).toBeFalse();
    });

    it('should return true for valid numbers, strings, and booleans', () => {
      expect(isValueDefined(0)).toBeTrue();
      expect(isValueDefined(-5.5)).toBeTrue();
      expect(isValueDefined('active')).toBeTrue();
      expect(isValueDefined(true)).toBeTrue();
      expect(isValueDefined(false)).toBeTrue();
    });
  });

  describe('isValueEqual', () => {
    it('should compare missing values stably', () => {
      expect(isValueEqual(null, undefined)).toBeTrue();
      expect(isValueEqual({ type: 'not_found' }, { type: 'not_found' })).toBeTrue();
      expect(isValueEqual({ type: 'not_found' }, null)).toBeFalse();
    });

    it('should compare booleans and numbers with literal casting', () => {
      expect(isValueEqual(true, 1)).toBeTrue();
      expect(isValueEqual(false, 0)).toBeTrue();
      expect(isValueEqual(true, 0)).toBeFalse();
    });

    it('should compare floating-point numbers with epsilon tolerance', () => {
      expect(isValueEqual(1.0, 1.0000000000001)).toBeTrue();
      expect(isValueEqual(1.0, 1.001)).toBeFalse();
    });

    it('should compare strings alphabetically', () => {
      expect(isValueEqual('ACTIVE', 'ACTIVE')).toBeTrue();
      expect(isValueEqual('active', 'ACTIVE')).toBeFalse();
    });
  });

  describe('formatValue', () => {
    it('should stringify values cleanly for labels', () => {
      expect(formatValue(null)).toBe('null');
      expect(formatValue(undefined)).toBe('Undefined');
      expect(formatValue({ type: 'not_found' })).toBe('not_found');
      expect(formatValue(NaN)).toBe('NaN');
      expect(formatValue(true)).toBe('TRUE');
      expect(formatValue(false)).toBe('FALSE');
      expect(formatValue(123)).toBe('123');
      expect(formatValue('IDLE')).toBe('IDLE');
    });
  });

  describe('isLabelEqual', () => {
    it('should match identical labels', () => {
      expect(isLabelEqual(16, 16)).toBeTrue();
      expect(isLabelEqual('before', 'before')).toBeTrue();
    });

    it('should match cross-type numbers and strings safely', () => {
      expect(isLabelEqual(16, '16')).toBeTrue();
      expect(isLabelEqual('16', 16)).toBeTrue();
    });

    it('should return false for completely different labels', () => {
      expect(isLabelEqual(16, 32)).toBeFalse();
      expect(isLabelEqual('before', 'after')).toBeFalse();
    });

    it('should handle null, undefined, and NaN gracefully', () => {
      expect(isLabelEqual(null, undefined)).toBeFalse();
      expect(isLabelEqual(16, undefined)).toBeFalse();
      expect(isLabelEqual('before', null)).toBeFalse();
    });
  });
});

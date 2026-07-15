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

import { MotionDataProcessor, RawMotionData } from './processor';

describe('MotionDataProcessor', () => {
  describe('Flattening', () => {
    it('should flatten nested features', () => {
      const rawData: RawMotionData = {
        frame_ids: [0, 16],
        features: [
          {
            name: 'test',
            type: 'complex',
            data_points: [
              { a: 1, b: { x: 10 } },
              { a: 2, b: { x: 20 } }
            ]
          }
        ]
      };

      const { featureNames, alignedData } = MotionDataProcessor.process(rawData);
      expect(featureNames).toContain('test.a');
      expect(featureNames).toContain('test.b.x');

      const dataA = alignedData.get('test.a')!;
      expect(dataA[0].actualValue).toBe(1);
      expect(dataA[1].actualValue).toBe(2);
    });

    it('should flatten array features correctly', () => {
      const rawData: RawMotionData = {
        frame_ids: [0, 16],
        features: [{ name: 'arr', type: 'float[]', data_points: [[1, 2], [3, 4]] }]
      };

      const { featureNames, alignedData } = MotionDataProcessor.process(rawData);
      expect(featureNames).toContain('arr[0]');
      expect(featureNames).toContain('arr[1]');
      expect(alignedData.get('arr[0]')![0].actualValue).toBe(1);
      expect(alignedData.get('arr[1]')![1].actualValue).toBe(4);
    });

    it('should sort nested indices and feature names naturally', () => {
      const rawData: RawMotionData = {
        frame_ids: [0],
        features: [
          {
            name: 'arr',
            type: 'float[]',
            data_points: [
              [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110]
            ]
          }
        ]
      };

      const { featureNames } = MotionDataProcessor.process(rawData);
      // Natural sort check: 'arr[2]' must come before 'arr[10]'
      const indexOfArr2 = featureNames.indexOf('arr[2]');
      const indexOfArr10 = featureNames.indexOf('arr[10]');
      expect(indexOfArr2).toBeLessThan(indexOfArr10);
    });
  });

  describe('Alignment', () => {
    it('should align actual and expected data by frame ID', () => {
      const actual: RawMotionData = {
        frame_ids: [0, 16, 32],
        features: [{ name: 'val', type: 'float', data_points: [1, 2, 3] }]
      };
      const expected: RawMotionData = {
        frame_ids: [0, 32],
        features: [{ name: 'val', type: 'float', data_points: [10, 30] }]
      };

      const { alignedData } = MotionDataProcessor.process(actual, expected);
      const data = alignedData.get('val')!;

      expect(data.length).toBe(3);
      expect(data[0].actualValue).toBe(1);
      expect(data[0].expectedValue).toBe(10);
      expect(data[1].expectedValue).toBeUndefined();
      expect(data[2].expectedValue).toBe(30);
    });

    it('should handle "before" and "after" frames with special coordinates', () => {
      const rawData: RawMotionData = {
        frame_ids: ['before', 0, 'after'],
        features: [{ name: 'val', type: 'float', data_points: [0, 1, 2] }]
      };

      const { alignedData } = MotionDataProcessor.process(rawData);
      const data = alignedData.get('val')!;

      expect(data[0].label).toBe('before');
      expect(data[0].frameId).toBe(-50);
      expect(data[1].label).toBe(0);
      expect(data[1].frameId).toBe(0);
      expect(data[2].label).toBe('after');
      expect(data[2].frameId).toBe(50);
    });

    it('should handle completely mismatched ranges (Opposite Ends scenario)', () => {
        const actual: RawMotionData = {
            frame_ids: [0, 10, 20],
            features: [{ name: 'f', type: 'float', data_points: [1, 2, 3] }]
        };
        const expected: RawMotionData = {
            frame_ids: [100, 110, 120],
            features: [{ name: 'f', type: 'float', data_points: [10, 20, 30] }]
        };
        const { alignedData } = MotionDataProcessor.process(actual, expected);
        const data = alignedData.get('f')!;
        expect(data.length).toBe(6); // 3 from actual, 3 from expected
        expect(data[0].frameId).toBe(0);
        expect(data[5].frameId).toBe(120);
    });

    it('should correctly sort diverse mixed frame IDs including relative, negative, decimal, and stringified types', () => {
      const actual: RawMotionData = {
        frame_ids: ['after', 'before', '10.5', -5, 0, '10.5'],
        features: [{ name: 'val', type: 'float', data_points: [1, 2, 3, 4, 5, 6] }]
      };

      const { alignedData } = MotionDataProcessor.process(actual);
      const data = alignedData.get('val')!;

      // Order must strictly be: 'before', -5, 0, '10.5', 'after'
      expect(data.length).toBe(5); // deduplicated
      expect(data[0].label).toBe('before');
      expect(data[1].label).toBe(-5);
      expect(data[2].label).toBe(0);
      expect(data[3].label).toBe('10.5');
      expect(data[4].label).toBe('after');
    });

    it('should handle stringified numeric frame IDs safely without fallbacks', () => {
      const rawData: RawMotionData = {
        frame_ids: ['before', '0', '100', 'after'],
        features: [{ name: 'val', type: 'float', data_points: [1, 2, 3, 4] }]
      };

      const { alignedData } = MotionDataProcessor.process(rawData);
      const data = alignedData.get('val')!;

      expect(data[0].frameId).toBe(-50); // next (0) - 50
      expect(data[1].frameId).toBe(0);   // parsed string '0'
      expect(data[2].frameId).toBe(100); // parsed string '100'
      expect(data[3].frameId).toBe(150); // prev (100) + 50
    });

    it('should format mixed-type nested properties cleanly with bracket vs dot notation', () => {
      const rawData: RawMotionData = {
        frame_ids: [0],
        features: [
          {
            name: 'mixedFeature',
            type: 'mixed',
            data_points: [
              { '0': 'arrayStyleProp', 'some_prop': 'objectStyleProp' }
            ]
          }
        ]
      };

      const { featureNames } = MotionDataProcessor.process(rawData);
      // '0' should format with brackets: 'mixedFeature[0]'
      expect(featureNames).toContain('mixedFeature[0]');
      // 'some_prop' should format with dot: 'mixedFeature.some_prop'
      expect(featureNames).toContain('mixedFeature.some_prop');
    });
  });

  describe('Value Parsing & Normalization', () => {
    it('should robustly detect NaN in various forms', () => {
      const rawData: RawMotionData = {
        frame_ids: [0, 16, 32],
        features: [{ name: 'val', type: 'mixed', data_points: [NaN, 'NaN', 1.0] }]
      };

      const { alignedData } = MotionDataProcessor.process(rawData);
      const data = alignedData.get('val')!;

      expect(data[0].actualValue).toBeNaN();
      expect(data[1].actualValue).toBeNaN();
      expect(data[2].actualValue).toBe(1.0);
    });

    it('should preserve boolean values as literals', () => {
      const rawData: RawMotionData = {
        frame_ids: [0, 16],
        features: [{ name: 'val', type: 'mixed', data_points: [true, 'false'] }]
      };

      const { alignedData } = MotionDataProcessor.process(rawData);
      const data = alignedData.get('val')!;

      expect(data[0].actualValue).toBe(true);
      expect(data[1].actualValue).toBe(false);
    });

    it('should handle "not_found" objects', () => {
      const rawData: RawMotionData = {
        frame_ids: [0],
        features: [{ name: 'test', type: 'float', data_points: [{ type: 'not_found' }] }]
      };

      const { alignedData } = MotionDataProcessor.process(rawData);
      const data = alignedData.get('test')!;
      expect(data[0].actualValue).toEqual({ type: 'not_found' });
    });
  });

  describe('Robustness and Edge Cases', () => {
    it('should handle undefined or empty actual and expected inputs gracefully', () => {
      const { featureNames, alignedData } = MotionDataProcessor.process(undefined, undefined);
      expect(featureNames).toEqual([]);
      expect(alignedData.size).toBe(0);
    });

    it('should flatten deeply nested recursive combinations of objects and arrays', () => {
      const rawData: RawMotionData = {
        frame_ids: [0],
        features: [
          {
            name: 'deep',
            type: 'complex',
            data_points: [
              { a: [ { b: 10 } ] }
            ]
          }
        ]
      };

      const { featureNames, alignedData } = MotionDataProcessor.process(rawData);
      // Path should resolve recursively to: deep.a[0].b
      expect(featureNames).toContain('deep.a[0].b');
      expect(alignedData.get('deep.a[0].b')![0].actualValue).toBe(10);
    });
  });
});

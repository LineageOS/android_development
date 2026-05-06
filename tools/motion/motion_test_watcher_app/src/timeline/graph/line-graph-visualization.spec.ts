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

import { LineGraphVisualization } from './line-graph-visualization';
import { PreviewService } from '../../service/preview.service';
import { BehaviorSubject } from 'rxjs';
import * as d3 from 'd3';
import { DataPoint } from './visualization';

describe('LineGraphVisualization', () => {
  let mockPreviewService: Partial<PreviewService>;

  beforeEach(() => {
    mockPreviewService = {
      currentFrameFromView$: new BehaviorSubject<number | null>(0),
      showMarker$: new BehaviorSubject<boolean>(true)
    };
  });

  it('should initialize with linear scale for numeric values', () => {
    const viz = new LineGraphVisualization(0, 100, 'test-id', mockPreviewService as PreviewService);
    const svg = d3.create('svg') as unknown as d3.Selection<SVGSVGElement, unknown, null, undefined>;
    const data: DataPoint[] = [{ x: 0, actualValue: 50, label: 0 }];
    viz.render(svg, data, 500, 300);

    const yValue = (viz as unknown as { getY(v: number | string | null): number }).getY(50);
    expect(yValue).toBeGreaterThan(0);
    expect(yValue).toBeLessThan(300);
  });

  it('should initialize with point scale for categorical values', () => {
    const stringValues = ['low', 'high'];
    const viz = new LineGraphVisualization(0, 0, 'test-id', mockPreviewService as PreviewService, null, stringValues);
    const svg = d3.create('svg') as unknown as d3.Selection<SVGSVGElement, unknown, null, undefined>;
    const data: DataPoint[] = [
      { x: 0, actualValue: 'low', label: 0 },
      { x: 10, actualValue: 'high', label: 10 }
    ];
    viz.render(svg, data, 500, 300);

    const helper = viz as unknown as { getY(v: number | string | null): number };
    const yLow = helper.getY('low');
    const yHigh = helper.getY('high');

    expect(yLow).toBeGreaterThan(yHigh); // 'low' alphabetically < 'high', but Y axis is inverted
  });

  it('should return valueOfUndefinedNumber for null values', () => {
    const viz = new LineGraphVisualization(10, 20, 'test-id', mockPreviewService as PreviewService);
    const helper = viz as unknown as { getY(v: number | string | null): number; valueOfUndefinedNumber: number };
    const undefinedY = helper.getY(null);
    expect(undefinedY).toBe(helper.valueOfUndefinedNumber);
  });

  it('should handle NotFound objects correctly', () => {
    const viz = new LineGraphVisualization(10, 20, 'test-id', mockPreviewService as PreviewService);
    const helper = viz as unknown as {
      getY(v: any): number;
      isValueEqual(a: any, b: any): boolean;
      valueOfUndefinedNumber: number
    };

    const notFoundObj = { type: 'not_found' };

    // Test Mapping - should map to bottom coordinate
    expect(helper.getY(notFoundObj)).toBeDefined();
    expect(helper.getY(notFoundObj)).not.toBeNaN();

    // Test Equality
    expect(helper.isValueEqual(notFoundObj, { type: 'not_found' })).toBeTrue();
    expect(helper.isValueEqual(notFoundObj, null)).toBeFalse();
  });
});

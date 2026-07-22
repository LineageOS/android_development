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

import * as d3 from 'd3';
import { drawExpected, drawActual, drawPresenceTracks, findGaps } from './data-renderer';
import { DrawingContext } from './value-utils';
import { GraphConfig, GraphColors, GraphDataPoint } from './models';

describe('Data Renderer', () => {
  let svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  let g: d3.Selection<SVGGElement, unknown, null, undefined>;
  let context: DrawingContext;

  const data: GraphDataPoint[] = [
    { frameId: 0, label: 0, actualValue: null, expectedValue: 0.2 },
    { frameId: 16, label: 16, actualValue: 0.5, expectedValue: NaN },
    { frameId: 32, label: 32, actualValue: 1.0, expectedValue: 1.0 }
  ];

  const colors: GraphColors = {
    gray: '#70757a',
    green: '#1e8e3e',
    blue: '#1a73e8',
    red: '#d93025',
    darkGray: '#3c4043',
    marker: '#d93025',
    grid: '#f1f3f4',
    tooltipBackground: 'rgba(255, 255, 255, 0.96)',
    tooltipText: '#3c4043',
    tooltipStroke: '#dadce0',
    hoverLine: '#1a73e8',
    amber: '#d97706',
    lightAmber: '#fef3c7'
  };

  const config: GraphConfig = {
    minValue: 0,
    maxValue: 1
  };

  beforeEach(() => {
    const el = document.createElement('div');
    svg = d3.select(el).append('svg');
    g = svg.append('g');

    context = {
      g,
      data,
      xScale: d3.scaleLinear().domain([0, 32]).range([0, 400]),
      yScale: d3.scaleLinear().domain([0, 1]).range([200, 0]),
      chartWidth: 400,
      chartHeight: 200,
      config,
      colors,
      margin: { top: 10, right: 10, bottom: 10, left: 10 },
      valueOfUndefinedNumber: -0.2,
      svg
    };
  });

  describe('findGaps', () => {
    it('should identify missing and invalid data points correctly', () => {
      const actualGaps = findGaps(data, 'actual');
      expect(actualGaps.length).toBe(1);
      expect(actualGaps[0].type).toBe('missing');
      expect(actualGaps[0].start).toBe(0);

      const expectedGaps = findGaps(data, 'expected');
      expect(expectedGaps.length).toBe(1);
      expect(expectedGaps[0].type).toBe('invalid');
      expect(expectedGaps[0].start).toBe(16);
    });
  });

  describe('drawPresenceTracks', () => {
    it('should draw rectangles for gaps on tracking channels with 3px height and legend-matching opacities', () => {
      drawPresenceTracks(context);
      const rects = g.selectAll<SVGRectElement, unknown>('rect');
      expect(rects.size()).toBeGreaterThan(0);

      // Verify track height is 3px
      rects.each(function() {
        const height = d3.select(this).attr('height');
        expect(height).toBe('3');
      });

      const missingRect = g.select<SVGRectElement>('rect[opacity="0.2"]');
      const invalidRect = g.select<SVGRectElement>('rect[opacity="0.4"]');
      expect(missingRect.size()).toBe(1);
      expect(invalidRect.size()).toBe(1);
    });

    it('should center 5px width rectangles on small/narrow gaps', () => {
      const narrowData: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: 0.5 },
        { frameId: 1, label: 1, actualValue: undefined }, // 1 frame gap where rawWidth might be small
        { frameId: 2, label: 2, actualValue: 0.5 }
      ];
      context.data = narrowData;
      context.xScale = d3.scaleLinear().domain([0, 2]).range([0, 2]); // rawWidth = 1px

      drawPresenceTracks(context);

      const gapRect = g.select<SVGRectElement>('rect[opacity="0.2"]');
      expect(gapRect.attr('width')).toBe('5');
      // midpoint is 1px. Centered 5px rect starts at 1 - 2.5 = -1.5
      expect(gapRect.attr('x')).toBe('-1.5');
    });
  });

  describe('drawExpected', () => {
    it('should render expected area path, line path, and dot circles', () => {
      drawExpected(context);
      expect(g.selectAll('.expected-area').size()).toBe(1);
      expect(g.selectAll('.expected-line').size()).toBe(1);
      expect(g.selectAll('.dot-expected').size()).toBe(2); // frameId 0 and 32 are defined
    });
  });

  describe('drawActual', () => {
    it('should render actual connection lines and dot circles', () => {
      drawActual(context);
      expect(g.selectAll('.dot-actual').size()).toBe(2); // frameId 16 and 32 are defined
    });
  });

  describe('isolated points rendering in large datasets', () => {
    it('should draw dot circles for isolated actual and expected values even in large datasets', () => {
      // Create a dataset with 350 points containing isolated values
      const largeData: GraphDataPoint[] = Array.from({ length: 350 }, (_, i) => ({
        frameId: i * 16,
        label: i * 16,
        actualValue: i === 100 ? 50 : undefined,
        expectedValue: i === 200 ? 60 : undefined
      }));

      const largeContext: DrawingContext = {
        ...context,
        data: largeData,
        xScale: d3.scaleLinear().domain([0, 350 * 16]).range([0, 400]),
        yScale: d3.scaleLinear().domain([0, 100]).range([200, 0])
      };

      // Draw expected
      drawExpected(largeContext);
      // Even though dataset has 350 elements, the isolated expected value at index 200 should be drawn
      expect(largeContext.g.selectAll('.dot-expected').size()).toBe(1);

      // Draw actual
      drawActual(largeContext);
      // The isolated actual value at index 100 should be drawn as well
      expect(largeContext.g.selectAll('.dot-actual').size()).toBe(1);
    });
  });
});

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
import { drawHover, getDataPointAtX } from './hover-renderer';
import { DrawingContext } from './value-utils';
import { GraphConfig, GraphColors, GraphDataPoint } from './models';

describe('Hover Renderer', () => {
  let svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  let g: d3.Selection<SVGGElement, unknown, null, undefined>;
  let context: DrawingContext;

  const data: GraphDataPoint[] = [
    { frameId: 0, label: 0, actualValue: 0.1 },
    { frameId: 16, label: 16, actualValue: 0.5 },
    { frameId: 32, label: 32, actualValue: 1.0 }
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

  describe('getDataPointAtX', () => {
    it('should find closest data point by inverted X value', () => {
      const scale = d3.scaleLinear().domain([0, 32]).range([0, 400]);
      // x=200 maps to frameId=16
      const pt = getDataPointAtX(200, data, scale);
      expect(pt).not.toBeNull();
      expect(pt!.frameId).toBe(16);
    });
  });

  describe('drawHover', () => {
    it('should draw hover crosshairs and overlay correctly', () => {
      drawHover(context);
      expect(g.selectAll('.marker-line').size()).toBe(2);
      expect(g.selectAll('.overlay').size()).toBe(1);
      expect(g.selectAll('.tooltip').size()).toBe(1);
    });
  });
});

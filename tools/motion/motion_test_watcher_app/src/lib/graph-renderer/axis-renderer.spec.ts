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
import { drawAxes, drawSectionDividers } from './axis-renderer';
import { DrawingContext } from './value-utils';
import { GraphConfig, GraphColors, GraphDataPoint } from './models';

describe('Axis Renderer', () => {
  let svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  let g: d3.Selection<SVGGElement, unknown, null, undefined>;
  let context: DrawingContext;

  const data: GraphDataPoint[] = [
    { frameId: 0, label: 'before', actualValue: 0.1 },
    { frameId: 16, label: 16, actualValue: 0.5 },
    { frameId: 32, label: 'after', actualValue: 1.0 }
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
    maxValue: 1,
    categoricalValues: ['0', 'false', 'IDLE']
  };

  beforeEach(() => {
    const el = document.createElement('div');
    svg = d3.select(el).append('svg');
    g = svg.append('g');

    context = {
      g,
      data,
      xScale: d3.scaleLinear().domain([0, 32]).range([0, 400]),
      yScale: d3.scalePoint().domain(config.categoricalValues!).range([200, 0]),
      chartWidth: 400,
      chartHeight: 200,
      config,
      colors,
      margin: { top: 10, right: 10, bottom: 10, left: 10 },
      valueOfUndefinedNumber: -0.2,
      svg
    };
  });

  it('should render axes correctly', () => {
    drawAxes(context);
    expect(g.selectAll('.axis').size()).toBeGreaterThan(0);
    expect(g.selectAll('.categorical-grid-line').size()).toBe(3);
  });

  it('should render section dividers between types', () => {
    drawSectionDividers(context);
    expect(g.selectAll('.section-divider').size()).toBe(2);
    expect(g.selectAll('text').nodes().map(n => (n as SVGTextElement).textContent)).toContain('Boolean');
  });

  it('should filter out fractional ticks for strictly whole-number and boolean datasets', () => {
    const integerData: GraphDataPoint[] = [
      { frameId: 0, label: 0, actualValue: true, expectedValue: false },
      { frameId: 16, label: 16, actualValue: false, expectedValue: true }
    ];

    context.data = integerData;
    context.yScale = d3.scaleLinear().domain([0, 1]).range([200, 0]);
    context.config = { ...context.config, categoricalValues: undefined, isIntegerDataset: true };

    drawAxes(context);

    const ticks = g.selectAll('.y.axis text').nodes().map(n => ((n as SVGTextElement).childNodes[0] as Text)?.data?.trim() ?? '');

    // Ticks should strictly contain whole numbers and no fractional decimals like "0.2" or "0.5"
    expect(ticks).toContain('0');
    expect(ticks).toContain('1');
    expect(ticks).not.toContain('0.2');
    expect(ticks).not.toContain('0.5');
  });

  it('should preserve boolean values false and true in visible ticks even when categorical values exceed maxTicks', () => {
    const manyCatValues = Array.from({ length: 25 }, (_, i) => `state_${i}`);
    manyCatValues.unshift('false');
    manyCatValues.push('true');

    context.config = { ...context.config, categoricalValues: manyCatValues };
    context.chartHeight = 100; // Small height forces tick sub-sampling
    context.yScale = d3.scalePoint().domain(manyCatValues).range([100, 0]);

    drawAxes(context);

    const ticks = g.selectAll('.y.axis text').nodes().map(n => ((n as SVGTextElement).childNodes[0] as Text)?.data?.trim() ?? '');
    expect(ticks).toContain('false');
    expect(ticks).toContain('true');
    expect(ticks[0]).toBe('false');
    expect(ticks[ticks.length - 1]).toBe('true');
  });

  it('should allow more than 8 numeric Y-axis ticks on tall expanded graphs', () => {
    context.config = { ...context.config, categoricalValues: undefined, isExpanded: true, minValue: 0, maxValue: 100 };
    context.chartHeight = 800; // Large display height
    context.yScale = d3.scaleLinear().domain([0, 100]).range([800, 0]);

    drawAxes(context);

    const tickCount = g.selectAll('.y.axis text').size();
    expect(tickCount).toBeGreaterThan(8);
  });
});

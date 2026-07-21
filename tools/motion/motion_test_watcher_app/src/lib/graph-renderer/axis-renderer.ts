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

import * as d3 from 'd3';
import { GraphDataPoint } from './models';
import { DrawingContext, isNotFound } from './value-utils';

/** Layout and spacing constants for axis and grid generation. */
const APPROX_TICK_WIDTH = 70;
const X_TICK_PADDING = 12;
const APPROX_Y_LABEL_HEIGHT = 38;
const Y_TICK_PADDING = 10;
const APPROX_NUM_Y_LABEL_HEIGHT = 48;
const LABEL_X_OFFSET = 5;
const LABEL_Y_OFFSET = 5;

export function drawAxes(context: DrawingContext): void {
  const { g, data, xScale, yScale, chartWidth, chartHeight, config, colors } = context;

  const maxPossibleTicks = Math.max(2, Math.floor(chartWidth / APPROX_TICK_WIDTH));
  const tickStep = Math.max(1, Math.ceil(data.length / maxPossibleTicks));

  const tickValues = data
    .filter((_, i) => i % tickStep === 0)
    .map(d => d.frameId);

  if (data.length > 0) {
    const lastFrameId = data[data.length - 1].frameId;
    if (tickValues[tickValues.length - 1] !== lastFrameId) {
      tickValues.push(lastFrameId);
    }
  }

  // Pre-calculate a Map for O(1) tick lookups during D3 axis formatting
  const dataMap = new Map<number, GraphDataPoint>(data.map(p => [p.frameId, p]));

  const xAxis = d3.axisBottom(xScale)
    .tickValues(tickValues)
    .tickSize(0)
    .tickPadding(X_TICK_PADDING)
    .tickFormat((d) => {
      const point = dataMap.get(d as number);
      if (!point) return '';
      if (point.label === 'before') return 'Before';
      if (point.label === 'after') return 'After';
      return typeof point.label === 'number' ? `${point.label}ms` : String(point.label);
    });

  const isCategorical = !!config.categoricalValues && config.categoricalValues.length > 0;
  const maxLabelLen = config.isExpanded ? 24 : 14;
  const truncatedLabelLen = maxLabelLen - 3;

  let yAxis: d3.Axis<string> | d3.Axis<d3.NumberValue>;
  if (isCategorical) {
    const allValues = config.categoricalValues!;
    const maxTicks = Math.floor(chartHeight / APPROX_Y_LABEL_HEIGHT); // At least APPROX_Y_LABEL_HEIGHT per label for readability

    let visibleValues = allValues;
    if (allValues.length > maxTicks) {
      const step = Math.ceil(allValues.length / maxTicks);
      visibleValues = allValues.filter((_, i) => i % step === 0);

      // Always ensure boolean values ('false', 'true') present in allValues are included in visibleValues
      for (const boolVal of ['false', 'true']) {
        if (allValues.includes(boolVal) && !visibleValues.includes(boolVal)) {
          visibleValues.push(boolVal);
        }
      }

      // Always ensure the first and last values are included if they aren't already
      if (!visibleValues.includes(allValues[allValues.length - 1])) {
        visibleValues.push(allValues[allValues.length - 1]);
      }

      // Re-sort visibleValues according to their original sequence in allValues to ensure correct Y-axis order
      visibleValues.sort((a, b) => allValues.indexOf(a) - allValues.indexOf(b));
    }

    yAxis = d3.axisLeft(yScale as d3.ScalePoint<string>)
      .tickValues(visibleValues)
      .tickSize(0)
      .tickPadding(Y_TICK_PADDING)
      .tickFormat(d => d.length > maxLabelLen ? d.substring(0, truncatedLabelLen) + '...' : d);
  } else {
    const scale = yScale as d3.ScaleLinear<number, number>;
    const calculatedTicks = Math.max(2, Math.floor(chartHeight / APPROX_NUM_Y_LABEL_HEIGHT));
    const maxTicks = config.isExpanded ? calculatedTicks : Math.min(5, calculatedTicks);
    let visibleTicks = scale.ticks(maxTicks);

    const isIntegerDataset = config.isIntegerDataset ?? false;

    // If it's an integer dataset, keep only the integer tick values to prevent fractional decimals
    if (isIntegerDataset) {
      visibleTicks = visibleTicks.filter(t => Number.isInteger(t));

      // Fallback: If filtering leaves nothing, use rounded domain bounds
      if (visibleTicks.length === 0) {
        const domain0 = scale.domain()[0];
        const domain1 = scale.domain()[1];
        if (Number.isFinite(domain0) && Number.isFinite(domain1)) {
          const minVal = Math.round(domain0);
          const maxVal = Math.round(domain1);
          visibleTicks.push(minVal);
          if (minVal !== maxVal) visibleTicks.push(maxVal);
        }
      }
    }

    yAxis = d3.axisLeft(scale)
      .tickValues(visibleTicks)
      .tickSize(0)
      .tickPadding(Y_TICK_PADDING)
      .tickFormat(d3.format('~g'));
  }

  if (!isCategorical) {
    const ticksToUse = (yAxis as any).tickValues() || (yScale as d3.ScaleLinear<number, number>).ticks(5);
    g.append('g')
      .attr('class', 'grid')
      .attr('stroke-opacity', 0.1)
      .call(d3.axisLeft(yScale as d3.ScaleLinear<number, number>)
        .tickValues(ticksToUse)
        .tickSize(-chartWidth)
        .tickFormat(() => '')
      )
      .lower();
  }

  if (!config.hideXAxis) {
    const xAxisGroup = g.append('g')
      .attr('class', 'x axis')
      .attr('transform', `translate(0, ${chartHeight})`)
      .call(xAxis as (g: d3.Selection<SVGGElement, unknown, null, undefined>) => void);

    xAxisGroup.select('.domain').remove();
    xAxisGroup.selectAll('text')
      .attr('fill', colors.gray)
      .style('font-size', '11px')
      .style('font-family', 'Roboto, sans-serif')
      .attr('font-weight', '400');
  }

  const yAxisGroup = g.append('g')
    .attr('class', 'y axis')
    .call(yAxis as (g: d3.Selection<SVGGElement, unknown, null, undefined>) => void);

  if (isCategorical) {
    // Add subtle horizontal lines for ALL categorical values so no visual info is lost
    g.selectAll('.categorical-grid-line')
      .data(config.categoricalValues!)
      .enter()
      .append('line')
      .attr('class', 'categorical-grid-line')
      .attr('x1', 0)
      .attr('x2', chartWidth)
      .attr('y1', d => (yScale as d3.ScalePoint<string>)(d) ?? 0)
      .attr('y2', d => (yScale as d3.ScalePoint<string>)(d) ?? 0)
      .attr('stroke', colors.grid)
      .attr('stroke-width', 0.5)
      .style('pointer-events', 'none')
      .lower();
  }

  yAxisGroup.select('.domain').remove();
  yAxisGroup.selectAll('text')
    .attr('fill', colors.gray)
    .style('font-size', '11px')
    .style('font-family', 'Roboto, sans-serif')
    .attr('font-weight', '400')
    .append('title')
    .text((d: any) => String(d));

  if (!isCategorical) {
    const [min, max] = (yScale as d3.ScaleLinear<number, number>).domain();
    if (min <= 0 && max >= 0) {
      const zeroPos = (yScale as d3.ScaleLinear<number, number>)(0);
      g.append('line')
        .attr('class', 'zero-line')
        .attr('x1', 0)
        .attr('x2', chartWidth)
        .attr('y1', zeroPos)
        .attr('y2', zeroPos)
        .attr('stroke', colors.gray)
        .attr('stroke-width', 1.5)
        .attr('stroke-opacity', 0.3)
        .style('pointer-events', 'none');
    }
  }
}

export function drawSectionDividers(context: DrawingContext): void {
  const { g, yScale, chartWidth, config, colors, margin } = context;

  if (!config.categoricalValues || config.categoricalValues.length < 2) return;

  const values = config.categoricalValues;
  const isBool = (s: string) => s === 'true' || s === 'false';
  const isNum = (s: string) => !isNaN(Number(s)) && s.trim() !== '';
  const getType = (s: string) => isNum(s) ? 'num' : (isBool(s) ? 'bool' : 'str');

  for (let i = 0; i < values.length - 1; i++) {
    const type1 = getType(values[i]);
    const type2 = getType(values[i + 1]);

    if (type1 !== type2) {
      const y1 = (yScale as d3.ScalePoint<string>)(values[i]) ?? 0;
      const y2 = (yScale as d3.ScalePoint<string>)(values[i + 1]) ?? 0;
      const midY = (y1 + y2) / 2;

      g.append('line')
        .attr('class', 'section-divider')
        .attr('x1', -margin.left)
        .attr('x2', chartWidth + margin.right)
        .attr('y1', midY)
        .attr('y2', midY)
        .attr('stroke', colors.gray)
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '4, 4')
        .attr('opacity', 0.2)
        .style('pointer-events', 'none');

      const sectionLabel = type2 === 'num' ? 'Numeric' : (type2 === 'bool' ? 'Boolean' : 'Labels');
      g.append('text')
        .attr('x', chartWidth + LABEL_X_OFFSET)
        .attr('y', midY - LABEL_Y_OFFSET)
        .attr('fill', colors.gray)
        .attr('opacity', 0.4)
        .style('font-size', '8px')
        .style('font-weight', '700')
        .style('text-transform', 'uppercase')
        .text(sectionLabel);
    }
  }
}

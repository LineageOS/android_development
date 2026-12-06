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
import { GraphDataPoint, GraphValue } from './models';
import { DrawingContext, isValueDefined, isValueEqual, getY } from './value-utils';

/** Layout constants for gaps presence tracks. */
const TRACK_HEIGHT = 3;
const ACTUAL_TRACK_Y_OFFSET = 26;
const EXPECTED_TRACK_Y_OFFSET = 31;

/** Performance threshold below which individual dot markers are always drawn. */
const SHOW_DOTS_THRESHOLD = 300;

export function findGaps(data: GraphDataPoint[], type: 'actual' | 'expected'): Array<{ start: number, end: number, type: 'missing' | 'invalid' }> {
  const gaps: Array<{ start: number, end: number, type: 'missing' | 'invalid' }> = [];
  let currentStart: number | null = null;
  let currentType: 'missing' | 'invalid' | null = null;

  const getGapType = (val: GraphValue): 'missing' | 'invalid' | null => {
    if (isValueDefined(val)) return null;
    if (val === 'NaN' || (typeof val === 'number' && isNaN(val))) return 'invalid';
    return 'missing';
  };

  for (let i = 0; i < data.length; i++) {
    const val = type === 'actual' ? data[i].actualValue : data[i].expectedValue;
    const typeAtFrame = getGapType(val);

    if (typeAtFrame !== null) {
      if (currentType === null) {
        currentStart = data[i].frameId;
        currentType = typeAtFrame;
      } else if (currentType !== typeAtFrame) {
        gaps.push({ start: currentStart!, end: data[i - 1].frameId, type: currentType });
        currentStart = data[i].frameId;
        currentType = typeAtFrame;
      }
    } else if (currentType !== null) {
      gaps.push({ start: currentStart!, end: data[i - 1].frameId, type: currentType });
      currentStart = null;
      currentType = null;
    }
  }

  if (currentType !== null) {
    gaps.push({ start: currentStart!, end: data[data.length - 1].frameId, type: currentType });
  }

  return gaps;
}

export function drawPresenceTracks(context: DrawingContext): void {
  const { g, data, xScale, chartHeight, colors } = context;
  const yPosActual = chartHeight + ACTUAL_TRACK_Y_OFFSET;
  const yPosExpected = chartHeight + EXPECTED_TRACK_Y_OFFSET;

  const drawTrack = (type: 'actual' | 'expected', y: number) => {
    const gaps = findGaps(data, type);
    gaps.forEach(gap => {
      const color = gap.type === 'invalid' ? colors.amber : colors.gray;
      const opacity = gap.type === 'invalid' ? 0.4 : 0.2;
      const bg = gap.type === 'invalid' ? colors.lightAmber : '#f1f3f4';
      const rawWidth = xScale(gap.end) - xScale(gap.start);
      const gapWidth = Math.max(5, rawWidth);
      const xPos = rawWidth < 5 ? (xScale(gap.start) + rawWidth / 2) - (gapWidth / 2) : xScale(gap.start);

      g.append('rect')
        .attr('x', xPos)
        .attr('y', y)
        .attr('width', gapWidth)
        .attr('height', TRACK_HEIGHT)
        .attr('fill', bg)
        .attr('rx', 1.5);

      g.append('rect')
        .attr('x', xPos)
        .attr('y', y)
        .attr('width', gapWidth)
        .attr('height', TRACK_HEIGHT)
        .attr('fill', color)
        .attr('opacity', opacity)
        .attr('rx', 1.5)
        .append('title')
        .text(gap.type === 'invalid' ? 'Invalid Data (NaN)' : 'Untracked Frame');
    });
  };

  drawTrack('actual', yPosActual);
  drawTrack('expected', yPosExpected);
}

export function drawExpected(context: DrawingContext): void {
  const { g, data, xScale, chartHeight, colors } = context;

  const isFeatureFailing = data.some(d =>
    isValueDefined(d.actualValue) &&
    isValueDefined(d.expectedValue) &&
    !isValueEqual(d.actualValue, d.expectedValue)
  );

  const expectedLine = d3
    .line<GraphDataPoint>()
    .x((d) => xScale(d.frameId))
    .y((d) => getY(d.expectedValue, context))
    .defined(d => isValueDefined(d.expectedValue));

  const area = d3.area<GraphDataPoint>()
    .x(d => xScale(d.frameId))
    .y0(chartHeight)
    .y1(d => getY(d.expectedValue, context))
    .defined(d => isValueDefined(d.expectedValue));

  g.append('path')
    .datum(data)
    .attr('class', 'expected-area')
    .attr('fill', isFeatureFailing ? colors.red : colors.green)
    .attr('opacity', 0.04)
    .attr('d', area);

  g.append('path')
    .datum(data)
    .attr('class', 'expected-line')
    .attr('fill', 'none')
    .attr('stroke', colors.green)
    .attr('stroke-width', 2.0)
    .attr('stroke-dasharray', '6, 4')
    .attr('d', expectedLine);

  const showDots = data.length < SHOW_DOTS_THRESHOLD;

  g.selectAll('.dot-expected')
    .data(data.filter((d, i) => isValueDefined(d.expectedValue) && (showDots || isIsolated(data, i, 'expectedValue'))))
    .enter()
    .append('circle')
    .attr('class', 'dot-expected')
    .attr('cx', (d) => xScale(d.frameId))
    .attr('cy', (d) => getY(d.expectedValue, context))
    .attr('r', 3)
    .attr('fill', 'white')
    .attr('stroke', colors.green)
    .attr('stroke-width', 1.5);
}

export function drawActual(context: DrawingContext): void {
  const { g, data, xScale, colors } = context;
  const showDots = data.length < SHOW_DOTS_THRESHOLD;

  for (let i = 0; i < data.length - 1; i++) {
    const p1 = data[i];
    const p2 = data[i + 1];
    if (!isValueDefined(p1.actualValue) || !isValueDefined(p2.actualValue)) continue;

    const segmentColor = !isValueEqual(p1.actualValue, p1.expectedValue) ||
                         !isValueEqual(p2.actualValue, p2.expectedValue)
                         ? colors.red : colors.blue;

    g.append('line')
      .attr('x1', xScale(p1.frameId))
      .attr('y1', getY(p1.actualValue, context))
      .attr('x2', xScale(p2.frameId))
      .attr('y2', getY(p2.actualValue, context))
      .attr('stroke', segmentColor)
      .attr('stroke-width', 2.5)
      .attr('stroke-linecap', 'round');
  }

  g.selectAll('.dot-actual')
    .data(data.filter((d, i) => isValueDefined(d.actualValue) && (showDots || isIsolated(data, i, 'actualValue'))))
    .enter()
    .append('circle')
    .attr('class', 'dot-actual')
    .attr('cx', (d) => xScale(d.frameId))
    .attr('cy', (d) => getY(d.actualValue, context))
    .attr('r', (d) => !isValueEqual(d.actualValue, d.expectedValue) ? 4 : 3)
    .attr('fill', (d) => !isValueEqual(d.actualValue, d.expectedValue) ? colors.red : colors.blue);
}

/** Determines if a data point has a defined value but is surrounded by undefined neighbors. */
function isIsolated(data: GraphDataPoint[], index: number, field: 'actualValue' | 'expectedValue'): boolean {
  const d = data[index];
  const value = d[field];
  if (!isValueDefined(value)) return false;
  const prevUndefined = index === 0 || !isValueDefined(data[index - 1][field]);
  const nextUndefined = index === data.length - 1 || !isValueDefined(data[index + 1][field]);
  return prevUndefined && nextUndefined;
}

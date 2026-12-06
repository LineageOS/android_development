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
import { GraphDataPoint } from './models';
import { DrawingContext, isValueDefined, isValueEqual, formatValue, getY } from './value-utils';

export function getDataPointAtX(x: number, data: GraphDataPoint[], xScale: d3.ScaleLinear<number, number>): GraphDataPoint | null {
  const xValue = xScale.invert(x);
  let closest = null;
  let minDistance = Infinity;
  for (const d of data) {
    const dist = Math.abs(d.frameId - xValue);
    if (dist < minDistance) {
      minDistance = dist;
      closest = d;
    }
  }
  return closest;
}

export function updateTooltip(
  point: GraphDataPoint,
  snappedXPos: number,
  tooltip: d3.Selection<SVGGElement, unknown, null, undefined>,
  context: DrawingContext
): void {
  const { config, colors, chartWidth, chartHeight } = context;
  const tooltipText = tooltip.select<SVGTextElement>('text');
  const tooltipRect = tooltip.select<SVGRectElement>('rect');

  const actualLabel = formatValue(point.actualValue);
  const expectedLabel = formatValue(point.expectedValue);
  const isFailing = !isValueEqual(point.actualValue, point.expectedValue);

  tooltipText.selectAll('tspan').remove();

  tooltipText.append('tspan')
    .attr('x', 10)
    .attr('dy', '1.4em')
    .style('font-weight', '700')
    .text(`Frame: ${String(point.label).charAt(0).toUpperCase() + String(point.label).slice(1)}`);

  tooltipText.append('tspan')
    .attr('x', 10)
    .attr('dy', '1.6em')
    .attr('fill', colors.blue)
    .text(`${config.solidLineLegend ?? 'Actual'}: `)
    .append('tspan')
    .style('font-weight', '700')
    .text(actualLabel);

  tooltipText.append('tspan')
    .attr('x', 10)
    .attr('dy', '1.4em')
    .attr('fill', colors.green)
    .text(`${config.dottedLineLegend ?? 'Expected'}: `)
    .append('tspan')
    .style('font-weight', '700')
    .text(expectedLabel);

  const textBBox = (tooltipText.node() as SVGTextElement).getBBox();
  tooltipRect.attr('width', textBBox.width + 20).attr('height', textBBox.height + 20);

  tooltipRect.attr('fill', isFailing ? '#fff5f5' : colors.tooltipBackground)
             .attr('stroke', isFailing ? '#feb2b2' : colors.tooltipStroke);

  let tooltipX = snappedXPos + 15;
  if (tooltipX + textBBox.width + 20 > chartWidth) {
    tooltipX = snappedXPos - textBBox.width - 35;
  }

  let tooltipY = getY(point.actualValue, context) - 20;
  if (tooltipY < 0) tooltipY = 20;
  if (tooltipY + textBBox.height + 20 > chartHeight) tooltipY = chartHeight - textBBox.height - 20;

  tooltip.attr('transform', `translate(${tooltipX},${tooltipY})`);
  tooltip.style('display', 'block');
  tooltip.style('opacity', 1);
}

export function drawHover(
  context: DrawingContext,
  onHover?: (frame: string | number | null) => void,
  onPointClick?: (point: GraphDataPoint) => void
): void {
  const { g, data, xScale, chartWidth, chartHeight, colors, svg } = context;

  const yMarkerLine = g.append('line')
      .attr('class', 'marker-line vertical')
      .attr('y1', 0)
      .attr('y2', chartHeight + 50)
      .attr('stroke', colors.blue)
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '4, 2')
      .style('opacity', 0)
      .style('pointer-events', 'none');

  const xMarkerLine = g.append('line')
      .attr('class', 'marker-line horizontal')
      .attr('x1', 0)
      .attr('x2', chartWidth)
      .attr('stroke', colors.gray)
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2, 2')
      .style('opacity', 0)
      .style('pointer-events', 'none');

  const tooltip = g.append('g')
      .attr('class', 'tooltip')
      .style('display', 'none')
      .style('pointer-events', 'none')
      .style('opacity', 0);

  const filterId = context.config.graphId ? `tooltip-shadow-${context.config.graphId}` : 'tooltip-shadow';

  const defs = svg.append('defs');
  const filter = defs.append('filter')
      .attr('id', filterId)
      .attr('height', '130%');
  filter.append('feGaussianBlur')
      .attr('in', 'SourceAlpha')
      .attr('stdDeviation', 3)
      .attr('result', 'blur');
  filter.append('feOffset')
      .attr('in', 'blur')
      .attr('dx', 1)
      .attr('dy', 2)
      .attr('result', 'offsetBlur');
  const feMerge = filter.append('feMerge');
  feMerge.append('feMergeNode').attr('in', 'offsetBlur');
  feMerge.append('feMergeNode').attr('in', 'SourceGraphic');

  const tooltipRect = tooltip.append('rect')
      .attr('fill', colors.tooltipBackground)
      .attr('stroke', colors.tooltipStroke)
      .attr('stroke-width', 1)
      .attr('rx', 8)
      .attr('filter', `url(#${filterId})`);

  tooltip.append('text')
      .attr('fill', colors.tooltipText)
      .style('font-size', '12px')
      .style('font-family', 'Roboto, sans-serif');

  g.append('rect')
    .attr('class', 'overlay')
    .attr('width', chartWidth)
    .attr('height', chartHeight + 50)
    .attr('fill', 'none')
    .attr('pointer-events', 'all')
    .on('mouseover', () => {
      yMarkerLine.style('opacity', 1);
      xMarkerLine.style('opacity', 0.5);
    })
    .on('mouseout', () => {
      yMarkerLine.style('opacity', 0);
      xMarkerLine.style('opacity', 0);
      tooltip.style('opacity', 0);
      if (onHover) onHover(null);
    })
    .on('click', (event: MouseEvent) => {
      const xPos = d3.pointer(event, g.node())[0];
      const point = getDataPointAtX(xPos, data, xScale);
      if (point && onPointClick) {
        onPointClick(point);
      }
    })
    .on('mousemove', (event: MouseEvent) => {
      const xPos = d3.pointer(event, g.node())[0];
      const point = getDataPointAtX(xPos, data, xScale);
      if (point) {
        const snappedXPos = xScale(point.frameId);
        yMarkerLine.attr('x1', snappedXPos).attr('x2', snappedXPos);

        const hasValidY = isValueDefined(point.actualValue);
        if (hasValidY) {
          const snappedYPos = getY(point.actualValue, context);
          if (snappedYPos >= 0 && snappedYPos <= chartHeight) {
            xMarkerLine.attr('y1', snappedYPos).attr('y2', snappedYPos).style('opacity', 0.5);
          } else {
            xMarkerLine.style('opacity', 0);
          }
        } else {
          xMarkerLine.style('opacity', 0);
        }

        updateTooltip(point, snappedXPos, tooltip, context);

        if (onHover) {
          onHover(point.label);
        }
      } else {
        tooltip.style('opacity', 0);
        if (onHover) onHover(null);
      }
    });
}

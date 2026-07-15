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

import { DrawingContext } from './value-utils';

export function drawLegend(context: DrawingContext, legendMarginBottom: number): void {
  const { g, chartHeight, config, colors } = context;

  const legend = g.append('g')
    .attr('class', 'legend')
    .attr('transform', `translate(0, ${chartHeight + legendMarginBottom - 10})`);

  let xOffset = 0;

  // Actual
  legend.append('line')
    .attr('x1', xOffset)
    .attr('y1', 0)
    .attr('x2', xOffset + 15)
    .attr('y2', 0)
    .attr('stroke', colors.blue)
    .attr('stroke-width', 3)
    .attr('stroke-linecap', 'round');

  legend.append('text')
    .attr('x', xOffset + 22)
    .attr('y', 0)
    .text(config.solidLineLegend ?? 'Actual')
    .attr('alignment-baseline', 'middle')
    .style('font-size', '12px')
    .style('font-family', 'Roboto, sans-serif');

  xOffset += 90;

  // Expected
  legend.append('line')
    .attr('x1', xOffset)
    .attr('y1', 0)
    .attr('x2', xOffset + 15)
    .attr('y2', 0)
    .attr('stroke', colors.green)
    .attr('stroke-dasharray', '4, 2')
    .attr('stroke-width', 2)
    .attr('stroke-linecap', 'round');

  legend.append('text')
    .attr('x', xOffset + 22)
    .attr('y', 0)
    .text(config.dottedLineLegend ?? 'Expected')
    .attr('alignment-baseline', 'middle')
    .style('font-size', '12px')
    .style('font-family', 'Roboto, sans-serif');

  xOffset += 110;

  // Untracked
  legend.append('rect')
    .attr('width', 15)
    .attr('height', 6)
    .attr('x', xOffset)
    .attr('y', -3)
    .attr('fill', colors.gray)
    .attr('opacity', 0.2)
    .attr('rx', 2);

  legend.append('text')
    .attr('x', xOffset + 22)
    .attr('y', 0)
    .text('Untracked')
    .attr('alignment-baseline', 'middle')
    .style('font-size', '12px')
    .style('font-family', 'Roboto, sans-serif');

  xOffset += 105;

  // Invalid
  legend.append('rect')
    .attr('width', 15)
    .attr('height', 6)
    .attr('x', xOffset)
    .attr('y', -3)
    .attr('fill', colors.amber)
    .attr('opacity', 0.4)
    .attr('rx', 2);

  legend.append('text')
    .attr('x', xOffset + 22)
    .attr('y', 0)
    .text('Invalid (NaN)')
    .attr('alignment-baseline', 'middle')
    .style('font-size', '12px')
    .style('font-family', 'Roboto, sans-serif');
}

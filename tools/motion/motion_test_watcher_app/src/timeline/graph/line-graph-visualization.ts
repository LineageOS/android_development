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

import { Visualization, DataPoint, COLORS } from './visualization';
import * as d3 from 'd3';
import { PreviewService } from '../../service/preview.service';
import { DataSource, isNotFound } from '../../model/golden';
import { Subscription } from 'rxjs';

export class LineGraphVisualization implements Visualization {
  minValue: number;
  maxValue: number;
  graphId: string;
  valueOfUndefinedNumber: number;
  dataSource: DataSource | null = null;
  viewSelectedCurrentFrame: number = 0;
  graph: unknown;
  private subscriptions = new Subscription();

  margin = { top: 20, right: 20, bottom: 30, left: 50 };
  chartWidth = 0;
  chartHeight = 0;
  legendMarginBottom = 50;
  xScale = d3.scaleLinear();
  yScale: unknown = d3.scaleLinear();
  solidLineLegend: string = '';
  dottedLineLegend: string = '';
  undefinedExpectedLegend: string = "Undefined Expected";
  undefinedActualLegend: string = "Undefined Actual";
  firstValidDataPoint: number = 0;
  currentShowMarkerState: boolean = true;

  constructor(
    minValue: number,
    maxValue: number,
    graphId: string,
    private previewService: PreviewService,
    dataSource: DataSource | null = null,
    private stringValues: string[] = []
  ) {
    this.minValue = minValue;
    this.maxValue = maxValue;
    this.valueOfUndefinedNumber = minValue - (Math.abs(maxValue - minValue) / 5); // one tick below the minValue
    this.graphId = graphId;
    this.dataSource = dataSource;

    this.subscriptions.add(
      this.previewService.currentFrameFromView$.subscribe((frame) => {
        if (this.viewSelectedCurrentFrame === frame) return;
        this.viewSelectedCurrentFrame = frame ? frame : 0;
        this.updateMarker();
      })
    );

    this.subscriptions.add(
      this.previewService.showMarker$.subscribe((showMarker) => {
        this.currentShowMarkerState = showMarker;
        if (!this.graph) return;
        (this.graph as d3.Selection<SVGGElement, unknown, null, undefined>).selectAll('.currentFrameLine').remove();
        if (!showMarker) return;
        this.addMarker(this.graph as d3.Selection<SVGGElement, unknown, null, undefined>, this.xScale(this.firstValidDataPoint));
      })
    );
  }

  destroy(): void {
    this.subscriptions.unsubscribe();
  }

  render(
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    data: DataPoint[],
    width: number,
    height: number
  ): void {
    this.chartWidth = width - this.margin.left - this.margin.right;
    this.chartHeight = height - this.margin.top - this.margin.bottom - this.legendMarginBottom;

    this.xScale = d3
      .scaleLinear()
      .domain(d3.extent(data, (d) => d.x) as [number, number])
      .range([0, this.chartWidth]);

    if (this.stringValues.length > 0) {
      this.yScale = d3.scalePoint()
        .domain(this.stringValues)
        .range([this.chartHeight, 0])
        .padding(0.5);
    } else {
      this.yScale = d3
        .scaleLinear()
        .domain([this.minValue, this.maxValue])
        .range([this.chartHeight, 0]);
    }

    const g = svg
      .append('g')
      .attr('id', this.graphId)
      .attr('transform', `translate(${this.margin.left},${this.margin.top})`);

    this.graph = g;

    // The x-value for the first playable video frame, derived from data[1].
    // data[0] represents a 'before' state with no corresponding video frame.
    this.firstValidDataPoint = data[1]?.x ?? 0;

    this.drawAxes(g, data);
    this.drawExpected(g, data);
    this.drawActual(g, data);
    this.drawLegend(g, data);
    this.drawHover(g, data);
    if (this.currentShowMarkerState) {
      this.addMarker(g, this.xScale(this.firstValidDataPoint));
    }
  }

  private drawAxes(g: d3.Selection<SVGGElement, unknown, null, undefined>, data: DataPoint[]) {
    // Calculate maximum number of ticks that can fit without overlapping
    // Assuming each label takes ~70px of space
    const maxPossibleTicks = Math.max(2, Math.floor(this.chartWidth / 70));
    const tickStep = Math.max(1, Math.ceil(data.length / maxPossibleTicks));

    const tickValues = data
      .filter((_, i) => i % tickStep === 0)
      .map(d => d.x);

    const xAxis = d3.axisBottom(this.xScale)
      .tickValues(tickValues)
      .tickFormat((d) => {
        const point = data.find(p => p.x === d as number);
        if (!point) return '';
        if (point.label === 'before') return 'Before';
        if (point.label === 'after') return 'After';
        return `${point.label}ms`;
      });

    let yAxis: d3.Axis<string> | d3.Axis<d3.NumberValue>;
    if (this.stringValues.length > 0) {
      yAxis = d3.axisLeft(this.yScale as d3.ScalePoint<string>);
    } else {
      // Calculate maximum number of ticks that can fit without overlapping
      // Assuming each label takes ~40px of space
      const maxPossibleYTicks = Math.max(2, Math.floor(this.chartHeight / 40));
      yAxis = d3.axisLeft(this.yScale as d3.ScaleLinear<number, number>)
        .ticks(maxPossibleYTicks);
    }

    const xAxisGroup = g.append('g')
      .attr('class', 'x axis')
      .attr('transform', `translate(0, ${this.chartHeight})`)
      .call(xAxis as any);

    xAxisGroup.selectAll('path').attr('stroke', COLORS.gray);
    xAxisGroup.selectAll('line').attr('stroke', COLORS.gray);
    xAxisGroup.selectAll('text')
      .attr('fill', COLORS.gray)
      .style('font-size', '10px')
      .attr('dy', '1em');

    const yAxisGroup = g.append('g')
      .attr('class', 'y axis')
      .call(yAxis as any);

    yAxisGroup.selectAll('path').attr('stroke', COLORS.gray);
    yAxisGroup.selectAll('line').attr('stroke', COLORS.gray);
    yAxisGroup.selectAll('text')
      .attr('fill', COLORS.gray)
      .style('font-size', '10px');
  }

  private drawExpected(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    data: DataPoint[]
  ) {
    const isValueDefined = (val: any) => {
      return val != null && !isNotFound(val) && !(typeof val === 'number' && isNaN(val));
    };

    const expectedLine = d3
      .line<DataPoint>()
      .x((d) => this.xScale(d.x))
      .y((d) => this.getY(d.expectedValue))
      .defined(d => isValueDefined(d.expectedValue))

    g.append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', COLORS.green)
      .attr('stroke-width', 2.4)
      .attr('stroke-dasharray', '10, 5')
      .attr('d', expectedLine);

    g.selectAll('.dot-expected')
      .data(data)
      .enter()
      .append('circle')
      .attr('class', 'dot-expected')
      .attr('cx', (d) => this.xScale(d.x))
      .attr('cy', (d) => this.getY(d.expectedValue))
      .attr('r', 5)
      .attr('fill', 'none')
      .attr('stroke', (d) => isValueDefined(d.expectedValue) ? COLORS.green : COLORS.dark_gray)
      .attr('stroke-width', 2);
  }

  private drawActual(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    data: DataPoint[]
  ) {
    const isValueDefined = (val: any) => {
      return val != null && !isNotFound(val) && !(typeof val === 'number' && isNaN(val));
    };

    for (let i = 0; i < data.length - 1; i++) {
      const p1 = data[i];
      const p2 = data[i + 1];
      if (!isValueDefined(p1.actualValue) || !isValueDefined(p2.actualValue)) {
        continue;
      }
      const segmentColor =
        !this.isValueEqual(p1.actualValue, p1.expectedValue) ||
        !this.isValueEqual(p2.actualValue, p2.expectedValue)
          ? COLORS.red : COLORS.blue;

      g.append('line')
        .attr('x1', this.xScale(p1.x))
        .attr('y1', this.getY(p1.actualValue))
        .attr('x2', this.xScale(p2.x))
        .attr('y2', this.getY(p2.actualValue))
        .attr('stroke', segmentColor)
        .attr('stroke-width', 2.5)
    }
    g.selectAll('.dot-actual')
      .data(data)
      .enter()
      .append('circle')
      .attr('class', 'dot-actual')
      .attr('cx', (d) => this.xScale(d.x))
      .attr('cy', (d) => this.getY(d.actualValue))
      .attr('r', (d) => { return !this.isValueEqual(d.actualValue, d.expectedValue) ? 4 : 3 })
      .attr('fill', (d) => {
        if (isValueDefined(d.actualValue)) {
          return !this.isValueEqual(d.actualValue, d.expectedValue) ? COLORS.red : COLORS.blue;
        }
        return COLORS.dark_gray;
      })
  }

  private isValueEqual(a: any, b: any): boolean {
    if (a === b) return true;
    if (isNotFound(a) && isNotFound(b)) return true;
    if (Number.isNaN(a) && Number.isNaN(b)) return true;
    return false;
  }

  private getY(value: number | string | any | undefined): number {
    const isUndefinedValue = value == null || isNotFound(value) || (typeof value === 'number' && isNaN(value));

    if (isUndefinedValue) {
      if (this.stringValues.length > 0) {
        return this.chartHeight + 20; // Fixed offset below bottom for categorical
      }
      return (this.yScale as d3.ScaleLinear<number, number>)(this.valueOfUndefinedNumber);
    }

    if (this.stringValues.length > 0) {
      return (this.yScale as d3.ScalePoint<string>)(value as string) ?? (this.chartHeight + 20);
    }
    return (this.yScale as d3.ScaleLinear<number, number>)(value as number);
  }

  private drawLegend(g: d3.Selection<SVGGElement, unknown, null, undefined>, data: DataPoint[]) {
    this.updateLegend();
    const legend = g
      .append('g')
      .attr('class', 'legend')
      .attr(
        'transform',
        `translate(0, ${this.chartHeight + this.legendMarginBottom})`
      );

    legend
      .append('line')
      .attr('x1', 0)
      .attr('y1', 0)
      .attr('x2', 10)
      .attr('y2', 0)
      .attr('stroke', COLORS.blue)
      .attr('stroke-width', 2.5);

    legend
      .append('line')
      .attr('x1', 10)
      .attr('y1', 0)
      .attr('x2', 20)
      .attr('y2', 0)
      .attr('stroke', COLORS.red)
      .attr('stroke-width', 2.5);

    legend
      .append('text')
      .attr('x', 25)
      .attr('y', 0)
      .text(this.solidLineLegend)
      .attr('alignment-baseline', 'middle');

    legend
      .append('line')
      .attr('x1', 85)
      .attr('y1', 0)
      .attr('x2', 105)
      .attr('y2', 0)
      .attr('stroke', COLORS.green)
      .attr('stroke-dasharray', '8, 3')
      .attr('stroke-width', 2.5);

    legend
      .append('text')
      .attr('x', 110)
      .attr('y', 0)
      .text(this.dottedLineLegend)
      .attr('alignment-baseline', 'middle');

    legend
      .append('circle')
      .attr('r', 5)
      .attr('cx', 195)
      .attr('cy', 0)
      .attr('fill', 'none')
      .attr('stroke', COLORS.dark_gray)
      .attr('stroke-width', 2);

    legend
      .append('text')
      .attr('x', 205)
      .attr('y', 0)
      .text(this.undefinedExpectedLegend)
      .attr('alignment-baseline', 'middle');

    legend
      .append('circle')
      .attr('r', 4)
      .attr('cx', 365)
      .attr('cy', 0)
      .attr('fill', COLORS.dark_gray)

    legend
      .append('text')
      .attr('x', 375)
      .attr('y', 0)
      .text(this.undefinedActualLegend)
      .attr('alignment-baseline', 'middle');
  }

  private drawHover(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    data: DataPoint[]
  ) {
    const YmarkerLine = g
      .append('line')
      .attr('class', 'marker-line vertical')
      .attr('y1', 0)
      .attr('y2', this.chartHeight)
      .attr('stroke', 'lightblue')
      .attr('stroke-width', 1)
      .style('opacity', 0);

    const XmarkerLine = g
      .append('line')
      .attr('class', 'marker-line horizontal')
      .attr('x1', 0)
      .attr('x2', this.chartWidth)
      .attr('stroke', 'lightblue')
      .attr('stroke-width', 1)
      .style('opacity', 0);

    const tooltip = g
      .append('g')
      .attr('class', 'tooltip')
      .style('display', 'none');

    const tooltipRect = tooltip
      .append('rect')
      .attr('fill', 'white')
      .attr('stroke', 'black')
      .attr('rx', 5);

    const tooltipText = tooltip.append('text').attr('fill', 'black');

    g.append('rect')
      .attr('class', 'overlay')
      .attr('width', this.chartWidth)
      .attr('height', this.chartHeight)
      .attr('fill', 'none')
      .attr('pointer-events', 'all')
      .on('mouseover', () => {
        YmarkerLine.style('opacity', 1);
        XmarkerLine.style('opacity', 1);
        tooltip.style('opacity', 1);
      })
      .on('mouseout', () => {
        YmarkerLine.style('opacity', 0);
        XmarkerLine.style('opacity', 0);
        tooltip.style('opacity', 0);
      })
      .on('click', (event: MouseEvent) => {
        const xPos = d3.pointer(event, g.node())[0];
        const dataPoint = this.getDataPointAtX(xPos, data);
        if (dataPoint && typeof dataPoint.label === 'number') {
          this.previewService.requestSeek(dataPoint.label);
        }
      })
      .on('mousemove', (event: MouseEvent) => {
        const xPos = d3.pointer(event, g.node())[0];
        const yPos = d3.pointer(event, g.node())[1];
        XmarkerLine.attr('y1', yPos).attr('y2', yPos);
        const dataPoint = this.getDataPointAtX(xPos, data);
        if (dataPoint) {
          const snappedXPos = this.xScale(dataPoint.x);
          YmarkerLine.attr('x1', snappedXPos).attr('x2', snappedXPos);

          tooltipText
            .text(`Frame: ${dataPoint.label}`)
            .append('tspan')
            .attr('x', 0)
            .attr('dy', '1.2em')
            .text(`${this.solidLineLegend}: ${dataPoint.actualValue}`)
            .append('tspan')
            .attr('x', 0)
            .attr('dy', '1.2em')
            .text(`${this.dottedLineLegend}: ${dataPoint.expectedValue}`);
          const textBBox = (tooltipText.node() as SVGTextElement).getBBox();
          tooltipRect
            .attr('x', textBBox.x - 5)
            .attr('y', textBBox.y - 5)
            .attr('width', textBBox.width + 10)
            .attr('height', textBBox.height + 10);

          let tooltipX = snappedXPos + 10;
          const tooltipWidth = textBBox.width + 10;
          if (tooltipX + tooltipWidth > this.chartWidth) {
            tooltipX = snappedXPos - tooltipWidth - 10;
          }

          tooltip.attr(
            'transform',
            `translate(${tooltipX},${this.getY(dataPoint.actualValue)})`
          );

          tooltip.style('display', 'block');
        } else {
          tooltip.style('display', 'none');
        }
      });
  }

  private getDataPointAtX(x: number, data: DataPoint[]): DataPoint | null {
    const xValue = this.xScale.invert(x);
    let closestDataPoint = null;
    let minDistance = Infinity;

    for (const dataPoint of data) {
      const distance = Math.abs(dataPoint.x - xValue);
      if (distance < minDistance) {
        minDistance = distance;
        closestDataPoint = dataPoint;
      }
    }
    return closestDataPoint;
  }

  private addMarker(
    g: d3.Selection<SVGGElement, unknown, null, undefined>,
    xPos: number
  ): void {
    g.append('line')
      .attr('class', 'currentFrameLine')
      .attr('x1', xPos)
      .attr('y1', -400)
      .attr('x2', xPos)
      .attr('y2', this.chartHeight)
      .attr('stroke', COLORS.red)
      .attr('stroke-width', 1)
      .attr('stroke-linecap', 'butt')
  }

  private updateMarker(): void {
    if (!this.graph) return;
    const g = this.graph as d3.Selection<SVGGElement, unknown, null, undefined>;
    g.selectAll('.currentFrameLine').remove();
    const xPos = this.xScale(this.viewSelectedCurrentFrame);
    if (xPos >= 0 && xPos <= this.chartWidth) {
      this.addMarker(g, xPos);
    }
  }

  private updateLegend(): void {
    switch (this.dataSource) {
      case DataSource.GERRIT:
        this.solidLineLegend = 'Right';
        this.dottedLineLegend = 'Left';
        break;
      default:
        this.solidLineLegend = 'Actual';
        this.dottedLineLegend = 'Expected';
        break;
    }
  }
}

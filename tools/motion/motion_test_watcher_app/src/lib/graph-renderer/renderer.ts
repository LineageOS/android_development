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
import { GraphConfig, GraphDataPoint, DEFAULT_COLORS } from './models';
import { DrawingContext, isLabelEqual } from './value-utils';
import { drawAxes, drawSectionDividers } from './axis-renderer';
import { drawExpected, drawActual, drawPresenceTracks } from './data-renderer';
import { drawLegend } from './legend-renderer';
import { drawHover } from './hover-renderer';

/** Default margins for the graph rendering layout. */
const DEFAULT_MARGIN = { top: 15, right: 60, bottom: 65, left: 100 };

/**
 * A generic renderer for line graphs and categorical charts using D3.js.
 * This class is decoupled from Angular and can be used in any environment.
 */
export class D3GraphRenderer {
  private margin = { ...DEFAULT_MARGIN };
  private legendMarginBottom = 60;
  private chartWidth = 0;
  private chartHeight = 0;
  private xScale = d3.scaleLinear();
  private yScale: d3.ScaleLinear<number, number> | d3.ScalePoint<string> = d3.scaleLinear();
  private valueOfUndefinedNumber: number;
  private colors = DEFAULT_COLORS;
  private g?: d3.Selection<SVGGElement, unknown, null, undefined>;
  private lastMarkerX: string | number | null = null;
  private showMarker = true;
  private data: GraphDataPoint[] = [];

  /** Callback triggered when a data point is clicked. */
  public onPointClick?: (point: GraphDataPoint) => void;

  /** Callback triggered when the graph is hovered. Passes the frame label or null. */
  public onHover?: (frame: string | number | null) => void;

  constructor(
    private readonly svg: d3.Selection<SVGSVGElement, unknown, null, undefined>,
    private config: GraphConfig
  ) {
    this.margin = config.margin ?? { ...DEFAULT_MARGIN };
    this.legendMarginBottom = config.hideLegend ? 0 : (config.legendMarginBottom ?? this.legendMarginBottom);
    this.colors = { ...DEFAULT_COLORS, ...config.colors };
    this.valueOfUndefinedNumber = config.minValue - (Math.abs(config.maxValue - config.minValue) / 5);
    this.showMarker = config.showMarker ?? true;
  }

  /** Updates the configuration and related metrics dynamically. */
  updateConfig(config: GraphConfig): void {
    this.config = config;
    this.margin = config.margin ?? { ...DEFAULT_MARGIN };
    this.legendMarginBottom = config.hideLegend ? 0 : (config.legendMarginBottom ?? 60);
    this.colors = { ...DEFAULT_COLORS, ...config.colors };
    this.valueOfUndefinedNumber = config.minValue - (Math.abs(config.maxValue - config.minValue) / 5);
    this.showMarker = config.showMarker ?? true;
  }

  /**
   * Updates the visibility of the marker.
   * @param visible Whether the marker should be shown.
   */
  public setShowMarker(visible: boolean): void {
    this.showMarker = visible;
    if (this.lastMarkerX !== null) {
      this.setMarker(this.lastMarkerX);
    }
  }

  /**
   * Externally sets the hover line position (sync).
   * Tooltips are strictly local to the hovered graph.
   * @param frame The frame label to hover over, or null to hide.
   */
  public setHoverLine(frame: number | string | null): void {
    if (!this.g || !this.data) return;
    const yMarkerLine = this.g.select<SVGLineElement>('.marker-line.vertical');

    if (frame === null) {
      yMarkerLine.style('opacity', 0);
      return;
    }

    const point = this.data.find(d => isLabelEqual(d.label, frame));
    if (point) {
      const snappedXPos = this.xScale(point.frameId);
      yMarkerLine.attr('x1', snappedXPos)
        .attr('x2', snappedXPos)
        .style('opacity', 1);
    }
  }

  /**
   * Renders the graph with the provided data and dimensions.
   * @param data The array of data points to render.
   * @param width The total width of the SVG container.
   * @param height The total height of the SVG container.
   */
  public render(data: GraphDataPoint[], width: number, height: number): void {
    this.data = data;
    this.svg.selectAll('*').remove();
    if (!data || data.length === 0) return;

    const effectiveLegendMargin = this.config.hideLegend ? 0 : this.legendMarginBottom;
    this.chartWidth = width - this.margin.left - this.margin.right;
    this.chartHeight = height - this.margin.top - this.margin.bottom - effectiveLegendMargin;

    if (this.chartWidth <= 0 || this.chartHeight <= 0) return;

    this.xScale = d3
      .scaleLinear()
      .domain(d3.extent(data, (d) => d.frameId) as [number, number])
      .range([0, this.chartWidth]);

    if (this.config.categoricalValues && this.config.categoricalValues.length > 0) {
      this.yScale = d3.scalePoint()
        .domain(this.config.categoricalValues)
        .range([this.chartHeight, 0])
        .padding(0.5);
    } else {
      this.yScale = d3
        .scaleLinear()
        .domain([this.config.minValue, this.config.maxValue])
        .range([this.chartHeight, 0]);
    }

    this.g = this.svg
      .append('g')
      .attr('transform', `translate(${this.margin.left},${this.margin.top})`);

    const context: DrawingContext = {
      g: this.g,
      data: this.data,
      xScale: this.xScale,
      yScale: this.yScale,
      chartWidth: this.chartWidth,
      chartHeight: this.chartHeight,
      config: this.config,
      colors: this.colors,
      margin: this.margin,
      valueOfUndefinedNumber: this.valueOfUndefinedNumber,
      svg: this.svg
    };

    drawAxes(context);
    drawSectionDividers(context);
    drawPresenceTracks(context);
    drawExpected(context);
    drawActual(context);

    if (!this.config.hideLegend) {
        drawLegend(context, this.legendMarginBottom);
    }

    drawHover(context, this.onHover, this.onPointClick);

    // Restore marker if it was already set
    if (this.lastMarkerX !== null) {
      this.setMarker(this.lastMarkerX);
    }
  }

  /**
   * Sets the active frame marker line position.
   * @param x The frame label to place the marker at, or null to hide.
   */
  public setMarker(x: string | number | null): void {
    this.lastMarkerX = x;
    if (!this.g || x === null || !this.data) return;
    this.g.selectAll('.currentFrameLine').remove();
    if (!this.showMarker) return;

    const point = this.data.find(d => isLabelEqual(d.label, x));
    if (point) {
        const xPos = this.xScale(point.frameId);
        if (xPos >= 0 && xPos <= this.chartWidth) {
          this.g.append('line')
            .attr('class', 'currentFrameLine')
            .attr('x1', xPos)
            .attr('y1', 0)
            .attr('x2', xPos)
            .attr('y2', this.chartHeight)
            .attr('stroke', this.colors.marker)
            .attr('stroke-width', 1.5);
        }
    }
  }
}

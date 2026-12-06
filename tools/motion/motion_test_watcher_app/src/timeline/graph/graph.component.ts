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

import { PreviewService } from './../../service/preview.service';
import {
  AfterViewInit,
  Component,
  Input,
  ViewChild,
  OnChanges,
  SimpleChanges,
  ElementRef,
  Output,
  EventEmitter,
  OnDestroy,
  HostBinding,
} from '@angular/core';
import { DataSource, MotionGoldenData } from '../../model/golden';
import * as d3 from 'd3';
import { NgIf } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { D3GraphRenderer, GraphDataPoint, GraphConfig, MotionDataProcessor, sortCategoricalValues, isNotFound } from '../../lib/graph-renderer';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-graph',
  standalone: true,
  imports: [NgIf, MatIconModule, MatTooltipModule],
  templateUrl: './graph.component.html',
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
    }
    :host(.is-expanded) {
      min-height: 650px;
      flex-grow: 1;
    }
  `]
})
export class GraphComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() data: GraphDataPoint[] = [];
  @Input() featureName: string | undefined;
  @Input() isExpanded: boolean = false;
  @Input() dataSource: DataSource | null = null;
  @Output() expand = new EventEmitter<string>();

  @HostBinding('class.is-expanded') get hostIsExpanded() {
    return this.isExpanded;
  }

  @ViewChild('chartContainer', { static: true })
  chartContainer!: ElementRef<HTMLDivElement>;

  /** Unique ID for the graph element. */
  public graphId: string = `graph-${Math.random().toString(36).substring(2, 9)}`;

  private renderer?: D3GraphRenderer;
  private width = 0;
  private height = 0;
  private resizeObserver: ResizeObserver | null = null;
  private readonly subscriptions = new Subscription();

  constructor(private readonly previewService: PreviewService) { }

  ngAfterViewInit(): void {
    this.width = this.chartContainer.nativeElement.offsetWidth;
    this.height = this.chartContainer.nativeElement.offsetHeight;
    this.render(); // Draw using the already-initialized renderer once dimensions are measured!
    this.setupResizeObserver();
    this.setupMarkerSubscription();
  }

  ngOnChanges(changes: SimpleChanges): void {
    const hasStructureChange = changes['data'] || changes['featureName'] || changes['dataSource'];
    const hasExpandedChange = changes['isExpanded'];

    if (hasStructureChange) {
      this.initRenderer();
      this.render();
    } else if (hasExpandedChange && this.renderer) {
      // High-performance: update config and re-render without destroying the SVG DOM node
      const config = this.getGraphConfig();
      this.renderer.updateConfig(config);
      this.render();
    }
  }

  ngOnDestroy(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    this.subscriptions.unsubscribe();
  }

  /**
   * Downloads the current graph as a PNG image.
   */
  public downloadGraph(): void {
    if (!this.chartContainer || !this.chartContainer.nativeElement) return;

    const svgElement = this.chartContainer.nativeElement.querySelector('svg');
    if (!svgElement) return;

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgElement);
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const downloadLink = document.createElement('a');
      downloadLink.href = pngUrl;
      downloadLink.download = `${this.featureName || 'graph'}.png`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
    };

    img.src = url;
  }

  private setupResizeObserver(): void {
    if (this.chartContainer && this.chartContainer.nativeElement) {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const newWidth = entry.contentRect.width;
          if (this.width !== newWidth) {
            this.width = newWidth;
            this.render();
          }
        }
      });
      this.resizeObserver.observe(this.chartContainer.nativeElement);
    }
  }

  private setupMarkerSubscription(): void {
    this.subscriptions.add(
      this.previewService.currentFrameFromView$.subscribe(frame => {
        if (this.renderer) {
          this.renderer.setMarker(frame);
        }
      })
    );

    this.subscriptions.add(
      this.previewService.showMarker$.subscribe(show => {
        if (this.renderer) {
          this.renderer.setShowMarker(show);
        }
      })
    );

    this.subscriptions.add(
      this.previewService.hoverFrame$.subscribe(frame => {
        if (this.renderer) {
          this.renderer.setHoverLine(frame);
        }
      })
    );
  }

  private initRenderer(): void {
    if (!this.chartContainer || !this.featureName || !this.data || this.data.length === 0) return;

    const config = this.getGraphConfig();

    this.chartContainer.nativeElement.innerHTML = '';
    const svg = d3.select(this.chartContainer.nativeElement).append('svg');
    this.renderer = new D3GraphRenderer(svg, config);

    this.renderer.onPointClick = (point) => {
      this.previewService.requestSeek(point.label);
    };

    this.renderer.onHover = (frame) => {
      this.previewService.setHoverFrame(frame);
    };
  }

  /**
   * Safe, precise range and configuration calculation, fully supporting
   * parsed floats, booleans, and clamped positive padding offsets.
   */
  private getGraphConfig(): GraphConfig {
    const allValues = this.data.flatMap(d => [d.actualValue, d.expectedValue]);

    // A value is "categorical" if it's a boolean, or a non-NaN string that is either empty/whitespace or non-numeric.
    const isCategoricalValue = (v: unknown) =>
        typeof v === 'boolean' ||
        (typeof v === 'string' &&
        v !== 'NaN' &&
        (v.trim() === '' || isNaN(Number(v))));

    const hasCategorical = allValues.some(isCategoricalValue);
    let categoricalValues: string[] = [];

    if (hasCategorical) {
      categoricalValues = Array.from(new Set(
        allValues
          .filter(v =>
            v !== null &&
            v !== undefined &&
            !isNotFound(v) &&
            !(typeof v === 'number' && isNaN(v)) &&
            v !== 'NaN'
          )
          .map(v => String(v))
      ));
      const hasBoolean = categoricalValues.some(v => v === 'true' || v === 'false');
      if (hasBoolean) {
        if (!categoricalValues.includes('false')) categoricalValues.push('false');
        if (!categoricalValues.includes('true')) categoricalValues.push('true');
      }
      sortCategoricalValues(categoricalValues);
    }

    // Helper to safely parse and extract numeric value representations, including booleans and numeric strings
    const getNumericValue = (v: unknown): number | null => {
      if (v === null || v === undefined) return null;
      if (typeof v === 'number' && !isNaN(v)) return v;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (typeof v === 'string' && v !== 'NaN') {
        const num = parseFloat(v);
        if (!isNaN(num)) return num;
      }
      return null;
    };

    const numericValues = allValues
      .map(getNumericValue)
      .filter((v): v is number => v !== null);

    const originalMin = d3.min(numericValues) ?? 0;
    const originalMax = d3.max(numericValues) ?? 1;

    let min = originalMin;
    if (numericValues.length === 0 || isNaN(min)) min = 0;
    let max = originalMax;
    if (numericValues.length === 0 || isNaN(max)) max = 1;

    if (min === max) {
      min = originalMin - 0.5;
      max = originalMax + 0.5;
    } else {
      const range = max - min;
      const padding = range * 0.08;
      max += padding;
      min -= padding;
      if (originalMin >= 0 && min < 0) {
        min = 0;
      }
    }

    const isIntegerDataset = this.data.every(d => {
      const act = d.actualValue;
      const exp = d.expectedValue;
      const isActInt = act === null || act === undefined || isNotFound(act) || typeof act === 'boolean' || (typeof act === 'number' && Number.isInteger(act));
      const isExpInt = exp === null || exp === undefined || isNotFound(exp) || typeof exp === 'boolean' || (typeof exp === 'number' && Number.isInteger(exp));
      return isActInt && isExpInt;
    });

    return {
      minValue: min,
      maxValue: max,
      isIntegerDataset,
      isExpanded: this.isExpanded,
      categoricalValues: categoricalValues.length > 0 ? categoricalValues : undefined,
      showMarker: true,
      hideXAxis: false,
      solidLineLegend: this.dataSource === DataSource.GERRIT ? 'Right' : 'Actual',
      dottedLineLegend: this.dataSource === DataSource.GERRIT ? 'Left' : 'Expected',
      graphId: this.graphId,
    };
  }

  private render(): void {
    if (this.renderer && this.width > 0 && this.height > 0) {
      const svg = d3.select(this.chartContainer.nativeElement).select<SVGSVGElement>('svg');
      svg.attr('width', this.width).attr('height', this.height);
      this.renderer.render(this.data, this.width, this.height);
    }
  }

}

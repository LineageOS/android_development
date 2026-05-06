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
} from '@angular/core';
import { MotionGoldenData, MotionGoldenFeature, DataSource } from '../../model/golden';
import { Visualization, DataPoint } from './visualization';
import { LineGraphVisualization } from './line-graph-visualization';
import { sortCategoricalValues } from './categorical-sorter';
import * as d3 from 'd3';
import { NgIf } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';

@Component({
  selector: 'app-graph',
  imports: [NgIf, MatIconModule, MatTooltipModule],
  templateUrl: './graph.component.html',
  styleUrl: './graph.component.css',
})
export class GraphComponent implements AfterViewInit, OnChanges, OnDestroy {
  constructor(private previewService: PreviewService) { }

  @Input() expectedData: MotionGoldenData | undefined;
  @Input() actualData: MotionGoldenData | undefined;
  @Input() featureName: string | undefined;
  @Input() isExpanded: boolean = false;
  @Input() showTestList: boolean = false;
  @Input() dataSource: DataSource | null = null;
  @Output() expand = new EventEmitter<string>();

  @ViewChild('chartContainer', { static: true })
  chartContainer!: ElementRef<HTMLDivElement>;
  graphId: string = `graph-${Math.random().toString(36).substring(2, 9)}`;

  private width!: number;
  private height!: number;
  private data: DataPoint[] = [];
  private visualization?: Visualization;
  private resizeObserver: ResizeObserver | null = null;

  ngAfterViewInit(): void {
    this.width = this.chartContainer.nativeElement.offsetWidth;
    this.height = this.chartContainer.nativeElement.offsetHeight;
    this.updateAndRender();
    this.setupResizeObserver();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (
      changes['actualData'] ||
      changes['expectedData'] ||
      changes['featureName']
    ) {
      this.updateAndRender();
    }
  }

  private setupResizeObserver(): void {
    if (this.chartContainer && this.chartContainer.nativeElement) {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const newWidth = entry.contentRect.width;
          if (this.width !== newWidth) {
            this.width = newWidth;
            this.createChart();
          }
        }
      });
      this.resizeObserver.observe(this.chartContainer.nativeElement);
    }
  }

  ngOnDestroy(): void {
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    this.visualization?.destroy();
  }

  private updateAndRender(): void {
    if (!this.featureName || !this.chartContainer) return;

    this.visualization?.destroy();
    this.data = [];

    const actualFeature = this.actualData?.features?.find(f => f.name === this.featureName);
    const expectedFeature = this.expectedData?.features?.find(f => f.name === this.featureName);

    const actualDataPoints = actualFeature?.data_points ?? [];
    const expectedDataPoints = expectedFeature?.data_points ?? [];

    const totalActualFrames = this.actualData?.frame_ids?.length ?? 0;
    const totalExpectedFrames = this.expectedData?.frame_ids?.length ?? 0;
    const frameIdSource = totalActualFrames >= totalExpectedFrames ? this.actualData : this.expectedData;
if (frameIdSource?.frame_ids) {
  for (let i = 0; i < frameIdSource.frame_ids.length; i++) {
    const frameId = frameIdSource.frame_ids[i];
    let x = typeof frameId === 'number' ? frameId : 0;
    if (frameId === 'after') {
      const prev = frameIdSource.frame_ids[i - 1];
      x = (typeof prev === 'number' ? prev : i * 16) + 50;
    } else if (frameId === 'before') {
      const next = frameIdSource.frame_ids[i + 1];
      x = (typeof next === 'number' ? next : i * 16) - 50;
    } else if (typeof frameId !== 'number') {
      x = i * 16;
    }

    const parseVal = (v: any) => {
      if (v === 'NaN') return Number.NaN;
      if (v === 'true' || v === true) return 1;
      if (v === 'false' || v === false) return 0;
      if (typeof v === 'string' && !isNaN(Number(v)) && v.trim() !== '') {
        return Number(v);
      }
      return v;
    };

    const point: DataPoint = { x, label: frameId };
    if (actualDataPoints[i] !== undefined) point.actualValue = parseVal(actualDataPoints[i]);
    if (expectedDataPoints[i] !== undefined) point.expectedValue = parseVal(expectedDataPoints[i]);
    this.data.push(point);
  }
}

// Determine Visualization
const allRawPoints = [...actualDataPoints, ...expectedDataPoints];
const isCategoricalValue = (it: any): it is string => {
  if (typeof it !== 'string') return false;
  if (it === 'NaN') return false;
  if (it === 'true' || it === 'false') return false;
  if (!isNaN(Number(it)) && it.trim() !== '') return false;
  return true;
};

const stringValues = Array.from(new Set(allRawPoints.filter(isCategoricalValue)));
    if (stringValues.length > 0) {      sortCategoricalValues(stringValues);
      this.visualization = new LineGraphVisualization(0, 0, this.graphId, this.previewService, this.dataSource, stringValues);
    } else {
      const numericValues = allRawPoints.filter((it): it is number => typeof it === 'number');
      let min = Math.min(...numericValues);
      if (numericValues.length === 0 || isNaN(min)) min = 0;
      let max = Math.max(...numericValues);
      if (numericValues.length === 0 || isNaN(max)) max = 1;

      if (min === max) max += 1;
      if (min !== 0) min -= (max - min) / 10;

      this.visualization = new LineGraphVisualization(min, max, this.graphId, this.previewService, this.dataSource);
    }

    this.createChart();
  }

  private createChart(): void {
    if (!this.visualization) return;
    this.chartContainer.nativeElement.innerHTML = '';
    const svg = d3
      .select(this.chartContainer.nativeElement)
      .append('svg')
      .attr('width', this.width)
      .attr('height', this.height);
    this.visualization.render(svg, this.data, this.width, this.height);
  }

  downloadGraph(): void {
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
}

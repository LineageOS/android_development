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
import { D3GraphRenderer } from './renderer';
import { GraphConfig, GraphDataPoint } from './models';

describe('D3GraphRenderer', () => {
  let svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
  let renderer: D3GraphRenderer;
  const config: GraphConfig = {
    minValue: 0,
    maxValue: 1,
    showMarker: true
  };

  beforeEach(() => {
    const el = document.createElement('div');
    svg = d3.select(el).append('svg');
    renderer = new D3GraphRenderer(svg, config);
  });

  describe('Core Rendering', () => {
    it('should render basic numeric data', () => {
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: 0.1, expectedValue: 0.1 },
        { frameId: 16, label: 16, actualValue: 0.5, expectedValue: 0.6 },
        { frameId: 32, label: 32, actualValue: 1.0, expectedValue: 1.0 }
      ];

      renderer.render(data, 500, 300);

      expect(svg.selectAll('.x.axis').size()).toBe(1);
      expect(svg.selectAll('.y.axis').size()).toBe(1);
      expect(svg.selectAll('.dot-actual').size()).toBe(3);
      expect(svg.selectAll('.dot-expected').size()).toBe(3);
      expect(svg.selectAll('.expected-line').size()).toBe(1);
    });

    it('should handle negative values in the domain', () => {
      const negativeConfig: GraphConfig = { minValue: -100, maxValue: 100 };
      const negRenderer = new D3GraphRenderer(svg, negativeConfig);
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: -50 },
        { frameId: 16, label: 16, actualValue: 50 }
      ];
      negRenderer.render(data, 500, 300);

      // Should render a zero baseline line
      expect(svg.select('.zero-line').size()).toBe(1);
    });

    it('should handle single data point gracefully', () => {
        const data = [{ frameId: 16, label: 16, actualValue: 50, expectedValue: 50 }];
        renderer.render(data, 500, 300);
        expect(svg.selectAll('.dot-actual').size()).toBe(1);
    });

    it('should handle completely empty data without crashing', () => {
        renderer.render([], 500, 300);
        expect(svg.selectAll('*').size()).toBe(0);
    });
  });

  describe('Categorical & Mixed Types', () => {
    it('should render categorical data with section dividers', () => {
      const catConfig: GraphConfig = {
        minValue: 0,
        maxValue: 1,
        categoricalValues: ['0', 'false', 'IDLE'] // Num, Bool, String
      };
      const catRenderer = new D3GraphRenderer(svg, catConfig);
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: '0' },
        { frameId: 16, label: 16, actualValue: 'false' },
        { frameId: 32, label: 32, actualValue: 'IDLE' }
      ];

      catRenderer.render(data, 500, 300);

      expect(svg.selectAll('.y.axis text').size()).toBe(3);
      expect(svg.selectAll('.section-divider').size()).toBe(2);

      const textContent = svg.selectAll('text').nodes()
          .map(n => (n as SVGTextElement).textContent?.trim());
      expect(textContent).toContain('Boolean');
      expect(textContent).toContain('Labels');
    });

    it('should truncate long categorical labels and add hover titles', () => {
      const longLabel = 'VERY_LONG_STATE_NAME_STRESS_TEST';
      const catConfig: GraphConfig = {
        minValue: 0,
        maxValue: 1,
        categoricalValues: [longLabel]
      };
      const catRenderer = new D3GraphRenderer(svg, catConfig);
      const data: GraphDataPoint[] = [{ frameId: 0, label: 0, actualValue: longLabel }];

      catRenderer.render(data, 500, 300);

      const axisTextNode = svg.select('.y.axis text').node() as SVGTextElement;
      const immediateText = Array.from(axisTextNode.childNodes)
          .filter(n => n.nodeType === Node.TEXT_NODE)
          .map(n => n.textContent)
          .join('').trim();

      expect(immediateText).toBe('VERY_LONG_S...');
      expect(svg.select('.y.axis text title').text()).toBe(longLabel);
    });
  });

  describe('Diagnostics (Untracked & NaN)', () => {
    it('should handle undefined and NaN values by rendering presence tracks', () => {
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: undefined },
        { frameId: 16, label: 16, actualValue: 0.5 },
        { frameId: 32, label: 32, actualValue: NaN }
      ];

      renderer.render(data, 500, 300);

      expect(svg.selectAll('.dot-actual').size()).toBe(1);
      const rects = svg.selectAll('rect:not(.overlay)');
      expect(rects.size()).toBeGreaterThan(0);

      const titles = svg.selectAll('title').nodes().map(n => (n as SVGElement).textContent);
      expect(titles).toContain('Untracked Frame');
      expect(titles).toContain('Invalid Data (NaN)');
    });

    it('should show both actual and expected tracks when gaps exist in both', () => {
        const data: GraphDataPoint[] = [
            { frameId: 0, label: 0, actualValue: null, expectedValue: 50 },
            { frameId: 16, label: 16, actualValue: 50, expectedValue: null }
        ];
        renderer.render(data, 500, 300);
        // We expect at least two rects (one for each track's gap)
        expect(svg.selectAll('rect:not(.overlay)').size()).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Precision & Mismatch', () => {
    it('should turn the expected area red if there is a mismatch', () => {
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: 0.5, expectedValue: 0.4 }
      ];
      renderer.render(data, 500, 300);
      expect(svg.select('.expected-area').attr('fill')).toBe('#d93025');
    });

    it('should turn the expected area green if all points match', () => {
      const data: GraphDataPoint[] = [
        { frameId: 0, label: 0, actualValue: 0.5, expectedValue: 0.5 }
      ];
      renderer.render(data, 500, 300);
      expect(svg.select('.expected-area').attr('fill')).toBe('#1e8e3e');
    });

    it('should treat extreme precision diffs as equal (tolerance test)', () => {
        const data: GraphDataPoint[] = [
            { frameId: 0, label: 0, actualValue: 1.0, expectedValue: 1.0000000000001 }
        ];
        renderer.render(data, 500, 300);
        // Should remain green due to 1e-9 tolerance
        expect(svg.select('.expected-area').attr('fill')).toBe('#1e8e3e');
    });
  });

  describe('Performance & Scaling', () => {
    it('should hide dots when data density is too high (>300 points)', () => {
      const largeData: GraphDataPoint[] = Array.from({ length: 301 }, (_, i) => ({
        frameId: i,
        label: i,
        actualValue: 0.5
      }));

      renderer.render(largeData, 500, 300);
      expect(svg.selectAll('.dot-actual').size()).toBe(0);
    });

    it('should prevent numeric Y-axis clumping by sub-sampling labels', () => {
        // Very small range that might cause many close ticks
        const tinyConfig: GraphConfig = { minValue: 0, maxValue: 0.00000001 };
        const tinyRenderer = new D3GraphRenderer(svg, tinyConfig);
        tinyRenderer.render([{ frameId: 0, label: 0, actualValue: 0 }], 500, 100); // Small height

        const labels = svg.selectAll('.y.axis text').size();
        // At 100px height with 30px spacing, we should have at most 3-4 labels
        expect(labels).toBeLessThanOrEqual(4);
    });
  });

  describe('Interactions & Sync', () => {
    it('should support string labels like "before" and "after" for marker placement', () => {
      const data: GraphDataPoint[] = [
        { frameId: -50, label: 'before', actualValue: 0 },
        { frameId: 0, label: 0, actualValue: 0.5 },
        { frameId: 50, label: 'after', actualValue: 1.0 }
      ];

      renderer.render(data, 500, 300);

      renderer.setMarker('before');
      expect(svg.select('.currentFrameLine').attr('x1')).toBe('0');

      renderer.setMarker('after');
      // chartWidth = 500 - 100 - 30 = 370
      expect(svg.select('.currentFrameLine').attr('x1')).toBe('370');
    });

    it('should show vertical hover line at correct position', () => {
        const data: GraphDataPoint[] = [
            { frameId: 0, label: 0, actualValue: 0.5 },
            { frameId: 100, label: 100, actualValue: 0.5 }
        ];
        renderer.render(data, 500, 300);
        renderer.setHoverLine(100);

        const hoverLine = svg.select('.marker-line.vertical');
        expect(hoverLine.style('opacity')).toBe('1');
        expect(hoverLine.attr('x1')).toBe('370');
    });
  });

  describe('Dynamic Configurations', () => {
    it('should support dynamic configuration updates via updateConfig', () => {
      const newConfig: GraphConfig = {
        minValue: 10,
        maxValue: 20,
        colors: { blue: '#00ff00', green: '#ff0000' }
      };

      renderer.updateConfig(newConfig);

      expect((renderer as any).config).toBe(newConfig);
      expect((renderer as any).colors.blue).toBe('#00ff00');
      expect((renderer as any).colors.green).toBe('#ff0000');
      expect((renderer as any).valueOfUndefinedNumber).toBe(8); // 10 - (10 / 5) = 8
    });

    it('should select expanded left margin (140) when isExpanded is set to true', () => {
      const expandedConfig: GraphConfig = {
        minValue: 0,
        maxValue: 100,
        isExpanded: true
      };
      renderer.updateConfig(expandedConfig);
      expect((renderer as any).margin.left).toBe(140);
    });
  });
});

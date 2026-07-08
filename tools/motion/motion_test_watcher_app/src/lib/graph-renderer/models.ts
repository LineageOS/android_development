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

export interface NotFoundValue {
  type: 'not_found';
}

export type GraphValue = number | string | boolean | NotFoundValue | undefined | null;

export interface GraphDataPoint {
  frameId: number;
  actualValue?: GraphValue;
  expectedValue?: GraphValue;
  label: string | number;
}

export interface GraphColors {
  gray: string;
  green: string;
  blue: string;
  red: string;
  darkGray: string;
  marker: string;
  grid: string;
  tooltipBackground: string;
  tooltipText: string;
  tooltipStroke: string;
  hoverLine: string;
  amber: string;
  lightAmber: string;
}

export const DEFAULT_COLORS: GraphColors = {
  gray: '#70757a',      // Google Gray
  green: '#1e8e3e',     // Google Green
  blue: '#1a73e8',      // Google Blue
  red: '#d93025',       // Google Red
  darkGray: '#3c4043',
  marker: '#d93025',
  grid: '#f1f3f4',
  tooltipBackground: 'rgba(255, 255, 255, 0.96)',
  tooltipText: '#3c4043',
  tooltipStroke: '#dadce0',
  hoverLine: '#1a73e8',
  amber: '#d97706',     // Amber-600
  lightAmber: '#fef3c7', // Amber-100
};

export interface GraphConfig {
  minValue: number;
  maxValue: number;
  categoricalValues?: string[];
  margin?: { top: number; right: number; bottom: number; left: number };
  legendMarginBottom?: number;
  showMarker?: boolean;
  hideLegend?: boolean;
  hideXAxis?: boolean;
  solidLineLegend?: string;
  dottedLineLegend?: string;
  undefinedExpectedLegend?: string;
  undefinedActualLegend?: string;
  colors?: Partial<GraphColors>;
  graphId?: string;
  isIntegerDataset?: boolean;
}

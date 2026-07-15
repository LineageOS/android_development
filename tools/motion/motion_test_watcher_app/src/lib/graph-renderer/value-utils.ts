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
import { GraphConfig, GraphColors, GraphDataPoint, GraphValue, NotFoundValue } from './models';

export interface DrawingContext {
  g: d3.Selection<SVGGElement, unknown, null, undefined>;
  data: GraphDataPoint[];
  xScale: d3.ScaleLinear<number, number>;
  yScale: d3.ScaleLinear<number, number> | d3.ScalePoint<string>;
  chartWidth: number;
  chartHeight: number;
  config: GraphConfig;
  colors: GraphColors;
  margin: { top: number; right: number; bottom: number; left: number };
  valueOfUndefinedNumber: number;
  svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
}

export function isNotFound(val: GraphValue): val is NotFoundValue {
  return !!val && typeof val === 'object' && (val as unknown as Record<string, unknown>)['type'] === 'not_found';
}

export function isValueDefined(val: GraphValue): boolean {
  if (val == null) return false;
  if (isNotFound(val)) return false;
  if (typeof val === 'number' && isNaN(val)) return false;
  if (typeof val === 'string' && (val === 'NaN' || val.toLowerCase() === 'undefined')) return false;
  return true;
}

export function isValueEqual(a: GraphValue, b: GraphValue): boolean {
  const aDef = isValueDefined(a);
  const bDef = isValueDefined(b);

  if (!aDef && !bDef) {
    // Both undefined: equal if both are 'not_found' OR both are other missing types
    return isNotFound(a) === isNotFound(b);
  }
  if (!aDef || !bDef) return false;

  if (a === b) return true;

  if (typeof a === 'boolean' && typeof b === 'number') return (a ? 1 : 0) === b;
  if (typeof a === 'number' && typeof b === 'boolean') return a === (b ? 1 : 0);

  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) < 1e-9;
  }

  return String(a) === String(b);
}

/**
 * Safely compares two frame labels (which can be a mix of strings or numbers)
 * with robust type coercion to prevent cross-type equality mismatches (e.g. 16 === '16').
 */
export function isLabelEqual(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;

  const aStr = String(a).trim();
  const bStr = String(b).trim();
  if (aStr === '' || bStr === '') {
    return String(a) === String(b);
  }

  return String(a) === String(b) || (Number(a) === Number(b) && !isNaN(Number(a)) && !isNaN(Number(b)));
}

export function formatValue(val: GraphValue): string {
  if (val === null) return 'null';
  if (val === undefined) return 'Undefined';
  if (isNotFound(val)) return 'not_found';
  if (typeof val === 'number' && isNaN(val)) return 'NaN';

  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';

  return String(val);
}

export function getY(value: GraphValue, context: DrawingContext): number {
  if (!isValueDefined(value)) {
    if (context.config.categoricalValues && context.config.categoricalValues.length > 0) {
      return context.chartHeight + 20;
    }
    return (context.yScale as d3.ScaleLinear<number, number>)(context.valueOfUndefinedNumber);
  }

  if (context.config.categoricalValues && context.config.categoricalValues.length > 0) {
    const stringValue = String(value);
    return (context.yScale as d3.ScalePoint<string>)(stringValue) ?? (context.chartHeight + 20);
  }
  const numericValue = typeof value === 'boolean' ? (value ? 1 : 0) : (value as number);
  return (context.yScale as d3.ScaleLinear<number, number>)(numericValue);
}

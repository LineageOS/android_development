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

import { GraphDataPoint, GraphValue, NotFoundValue } from './models';

/** Default fallback duration for a single video frame (in milliseconds). */
const DEFAULT_FRAME_MS = 16;

/** Robustly checks if a value represents a valid numeric string or number. */
const isNumeric = (v: unknown): boolean => {
  if (v === null || (typeof v !== 'string' && typeof v !== 'number')) return false;
  const s = String(v).trim();
  return s !== '' && !isNaN(Number(s));
};

/** Interface representing a single feature in the raw motion JSON. */
export interface RawMotionFeature {
  name: string;
  type: string;
  data_points: unknown[];
}

/** Interface representing the root motion JSON structure. */
export interface RawMotionData {
  frame_ids: Array<string | number>;
  features: RawMotionFeature[];
}

export class MotionDataProcessor {
  static process(actual?: RawMotionData, expected?: RawMotionData): { featureNames: string[], alignedData: Map<string, GraphDataPoint[]> } {
    const flattenedActual = actual ? this.flatten(actual) : [];
    const flattenedExpected = expected ? this.flatten(expected) : [];

    const featureNames = Array.from(new Set([
      ...flattenedActual.map(f => f.name),
      ...flattenedExpected.map(f => f.name)
    ])).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    const actualFrameIds = actual?.frame_ids ?? [];
    const expectedFrameIds = expected?.frame_ids ?? [];

    const allFrameIds = Array.from(new Set([...actualFrameIds, ...expectedFrameIds])).sort((a, b) => {
      if (a === 'before') return -1;
      if (b === 'before') return 1;
      if (a === 'after') return 1;
      if (b === 'after') return -1;
      const aNum = isNumeric(a) ? Number(a) : 0;
      const bNum = isNumeric(b) ? Number(b) : 0;
      return aNum - bNum;
    });

    // Precalculate frame coordinates once O(F) to prevent O(F * M) repeated invocations inside the features loop
    const calculatedFrameIds = allFrameIds.map((frameId, i) => this.calculateFrameId(frameId, allFrameIds, i));

    // Precompute frame ID index Maps to reduce indexOf complexity from O(F) to O(1), optimizing alignment to O(M * F)
    const actualFrameIdxMap = new Map<string | number, number>(actualFrameIds.map((id, i) => [id, i]));
    const expectedFrameIdxMap = new Map<string | number, number>(expectedFrameIds.map((id, i) => [id, i]));

    const alignedData = new Map<string, GraphDataPoint[]>();

    // Optimize lookup complexity from O(N^2) to O(N) by mapping lists to key-value lookups
    const actualMap = new Map<string, RawMotionFeature>(flattenedActual.map(f => [f.name, f]));
    const expectedMap = new Map<string, RawMotionFeature>(flattenedExpected.map(f => [f.name, f]));

    for (const name of featureNames) {
      const actualFeature = actualMap.get(name);
      const expectedFeature = expectedMap.get(name);

      const points: GraphDataPoint[] = allFrameIds.map((frameId, i) => {
        const point: GraphDataPoint = { frameId: calculatedFrameIds[i], label: frameId };

        if (actualFeature) {
          const idx = actualFrameIdxMap.get(frameId);
          if (idx !== undefined) point.actualValue = this.parseValue(actualFeature.data_points[idx]);
        }

        if (expectedFeature) {
          const idx = expectedFrameIdxMap.get(frameId);
          if (idx !== undefined) point.expectedValue = this.parseValue(expectedFeature.data_points[idx]);
        }

        return point;
      });

      alignedData.set(name, points);
    }

    return { featureNames, alignedData };
  }

  private static flatten(data: RawMotionData): RawMotionFeature[] {
    const result: RawMotionFeature[] = [];
    for (const feature of data.features) {
      result.push(...this.flattenFeature(feature));
    }
    return result;
  }

  private static flattenFeature(feature: RawMotionFeature): RawMotionFeature[] {
    const keys = new Set<string>();

    for (const p of feature.data_points) {
      if (Array.isArray(p)) {
        p.forEach((_, i) => keys.add(String(i)));
      } else if (this.isRecord(p) && !this.isNotFound(p)) {
        Object.keys(p).forEach(k => keys.add(k));
      }
    }

    if (keys.size === 0) return [feature];

    return Array.from(keys).flatMap(key => {
      // Use explicit regex to format array-style integer indices vs dot-notation properties
      const isArrayIdx = /^\d+$/.test(key);
      const suffix = isArrayIdx ? `[${key}]` : `.${key}`;

      const subFeature: RawMotionFeature = {
        name: `${feature.name}${suffix}`,
        type: feature.type,
        data_points: feature.data_points.map(p => {
          if (Array.isArray(p)) return p[Number(key)];
          if (this.isRecord(p)) {
            if (this.isNotFound(p)) return p;
            return p[key];
          }
          return undefined;
        })
      };
      return this.flattenFeature(subFeature);
    });
  }

  private static calculateFrameId(frameId: string | number, allFrameIds: Array<string | number>, index: number): number {
    if (typeof frameId === 'number') return frameId;

    if (frameId !== 'before' && frameId !== 'after' && isNumeric(frameId)) {
      return Number(frameId);
    }

    if (frameId === 'before') {
      const next = allFrameIds[index + 1];
      const nextNum = isNumeric(next) ? Number(next) : NaN;
      return (!isNaN(nextNum) ? nextNum : index * DEFAULT_FRAME_MS) - 50;
    }
    if (frameId === 'after') {
      const prev = allFrameIds[index - 1];
      const prevNum = isNumeric(prev) ? Number(prev) : NaN;
      return (!isNaN(prevNum) ? prevNum : index * DEFAULT_FRAME_MS) + 50;
    }

    return index * DEFAULT_FRAME_MS;
  }

  private static parseValue(v: unknown): GraphValue {
    if (v === 'NaN') return Number.NaN;
    if (v === 'true' || v === true) return true;
    if (v === 'false' || v === false) return false;
    if (typeof v === 'string' && isNumeric(v)) {
      return Number(v);
    }
    if (this.isNotFound(v)) return v;
    if (typeof v !== 'object' || v === null) {
      return v as GraphValue;
    }
    return undefined;
  }

  private static isNotFound(p: unknown): p is NotFoundValue {
    return !!p && typeof p === 'object' && (p as Record<string, unknown>)['type'] === 'not_found';
  }

  private static isRecord(p: unknown): p is Record<string, unknown> {
    return !!p && typeof p === 'object' && !Array.isArray(p);
  }
}

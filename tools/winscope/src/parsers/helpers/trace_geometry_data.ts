/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {assertBigInt} from '@common/assert';
import {Rect} from '@common/geometry/rect';
import {TransformMatrix} from '@common/geometry/transform_matrix';
import {TraceProcessor} from '@trace_processor/trace_processor';

/**
 * Builds a TraceGeometryData object from a trace processor. This is done by
 * querying the trace processor for all rects and transforms and then building
 * the TraceGeometryData object from the results.
 *
 * @param traceProcessor The trace processor to use for querying the data.
 * @return A promise that resolves to a TraceGeometryData object.
 */
export async function buildTraceGeometryData(
    traceProcessor: TraceProcessor,
    ): Promise<TraceGeometryData> {
  const rectsMap = new Map<bigint, Rect>();
  const transformMap = new Map<bigint, TransformMatrix>();

  const allRects = `SELECT
      rr.id,
      rr.x,
      rr.y,
      rr.w,
      rr.h
      FROM android_winscope_rect AS rr`;

  const allTransforms = `SELECT
      lt.id,
      lt.dsdx,
      lt.dtdx,
      lt.dsdy,
      lt.dtdy,
      lt.tx,
      lt.ty
      FROM android_winscope_transform as lt`;

  const rectsResults = await traceProcessor.query(allRects);
  const transformResults = await traceProcessor.query(allTransforms);

  for (const row = rectsResults.iter({}); row.valid(); row.next()) {
    const currentId = assertBigInt(row.get('id'));
    const getNumber = (colName: string): number => Number(row.get(colName));
    const newRect = new Rect(
        getNumber('x'),
        getNumber('y'),
        getNumber('w'),
        getNumber('h'),
    );
    rectsMap.set(currentId, newRect);
  }

  for (const row = transformResults.iter({}); row.valid(); row.next()) {
    const currentId = assertBigInt(row.get('id'));
    const getNumber = (colName: string): number => Number(row.get(colName));
    const newTransform = new TransformMatrix(
        getNumber('dsdx'),
        getNumber('dtdx'),
        getNumber('tx'),
        getNumber('dtdy'),
        getNumber('dsdy'),
        getNumber('ty'),
    );
    transformMap.set(currentId, newTransform);
  }

  return new TraceGeometryData(rectsMap, transformMap);
}

/**
 * A class for retrieving pre-fetched rects and transforms.
 */
export class TraceGeometryData {
  static fromDto(dto: TraceGeometryDataDto): TraceGeometryData {
    return new TraceGeometryData(dto.rectsMap, dto.transformMap);
  }

  constructor(
      private readonly rectsMap: ReadonlyMap<bigint, Rect> = new Map(),
      private readonly transformMap:
          ReadonlyMap<bigint, TransformMatrix> = new Map(),
  ) {}

  getRect(id: bigint): Rect|undefined {
    return this.rectsMap.get(id);
  }

  getTransform(id: bigint): TransformMatrix|undefined {
    return this.transformMap.get(id);
  }

  toDto(): TraceGeometryDataDto {
    return {
      rectsMap: this.rectsMap,
      transformMap: this.transformMap,
    };
  }
}

/**
 * Data Transfer Object (DTO) representation of TraceGeometryData.
 *
 * Required for sending data to/from worker threads.
 */
export declare interface TraceGeometryDataDto {
  rectsMap: ReadonlyMap<bigint, Rect>;
  transformMap: ReadonlyMap<bigint, TransformMatrix>;
}

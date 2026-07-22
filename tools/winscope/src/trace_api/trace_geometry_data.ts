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

import {Rect} from '@common/geometry/rect';
import {TransformMatrix} from '@common/geometry/transform_matrix';

/**
 * A class for retrieving pre-fetched rects and transforms.
 */
export class TraceGeometryData {
  static fromDto(dto: TraceGeometryDataDto): TraceGeometryData {
    return new TraceGeometryData(dto.rectsMap, dto.transformMap);
  }

  constructor(
    private readonly rectsMap: ReadonlyMap<bigint, Rect> = new Map(),
    private readonly transformMap: ReadonlyMap<
      bigint,
      TransformMatrix
    > = new Map(),
  ) {}

  getRect(id: bigint): Rect | undefined {
    return this.rectsMap.get(id);
  }

  getTransform(id: bigint): TransformMatrix | undefined {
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

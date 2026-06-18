/*
 * Copyright (C) 2024 The Android Open Source Project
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

import {CornerRadii, CornerRadiiDto} from '@common/geometry/corner_radii';
import {Rect, RectDto} from '@common/geometry/rect';
import {Region} from '@common/geometry/region';
import {TransformMatrix, TransformMatrixDto,} from '@common/geometry/transform_matrix';

import {Item} from './item';

/**
 * A rectangle in a trace.
 */
export class TraceRect extends Rect implements Item {
  static override fromDto(dto: TraceRectDto): TraceRect {
    return new TraceRect(
        dto.x,
        dto.y,
        dto.w,
        dto.h,
        dto.id,
        dto.name,
        dto.cornerRadii ? CornerRadii.fromDto(dto.cornerRadii) : undefined,
        TransformMatrix.fromDto(dto.transform),
        dto.groupId,
        dto.isVisible,
        dto.isDisplay,
        dto.isActiveDisplay,
        dto.depth,
        dto.opacity,
        dto.isSpy,
        dto.fillRegion,
    );
  }

  constructor(
      x: number,
      y: number,
      w: number,
      h: number,
      readonly id: string,
      readonly name: string,
      readonly cornerRadii: CornerRadii|undefined,
      readonly transform: TransformMatrix,
      readonly groupId: number,
      readonly isVisible: boolean,
      readonly isDisplay: boolean,
      readonly isActiveDisplay: boolean,
      readonly depth: number,
      readonly opacity: number|undefined,
      readonly isSpy: boolean,
      readonly fillRegion: Region|undefined,
  ) {
    super(x, y, w, h);
  }
}

/**
 * Data Transfer Object (DTO) representation of a TraceRect.
 *
 * Required for sending trace rects to/from worker threads.
 */
export declare interface TraceRectDto extends RectDto {
  id: string;
  name: string;
  cornerRadii?: CornerRadiiDto;
  transform: TransformMatrixDto;
  groupId: number;
  isVisible: boolean;
  isDisplay: boolean;
  isActiveDisplay: boolean;
  depth: number;
  opacity?: number;
  isSpy: boolean;
  fillRegion?: Region;
}

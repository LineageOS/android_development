/*
 * Copyright (C) 2026 The Android Open Source Project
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

import {TraceGeometryDataDto} from '@parsers/helpers/trace_geometry_data';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNodeDto} from '@tree_node/hierarchy_tree_node';
import {RectsForTrace} from '@tree_node/rect_extractor_result';

/**
 * Messages sent from the UI to the PlaybackWorker.
 */
export declare interface PlaybackPresenterMessage {
  perfettoDescriptorsFilePath: string;
  start: number;
  end: number;
  snapshotBatches: Uint8Array[] | undefined;
  nodeBatches: Uint8Array[];
  type: TraceType;
  traceGeometryData: TraceGeometryDataDto;
  visibleRectsMap: RectsForTrace;
  bufferRequestId: number;
}

/**
 * Messages sent from the PlaybackWorker to the UI.
 */
export declare interface PlaybackWorkerMessage {
  bufferRequestId: number;
  trees: HierarchyTreeNodeDto[];
}

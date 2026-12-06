/*
 * Copyright (C) 2023 The Android Open Source Project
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

import {assertDefined} from '@common/assert';

import {CustomQuery, CustomQueryTraceEntry} from './custom_query';
import {FrameMapBuilder} from './frame_map_builder';
import {FramesRange} from './index_types';
import {Trace, TraceEntry} from './trace';
import {TraceType} from './trace_type';
import {Traces} from './traces';

/**
 * Maps frames between different trace types.
 *
 * The mapper first picks the most reliable trace (e.g., screen recording)
 * and uses its entries as the base for frame information. It then propagates
 * this frame information to other traces based on time and other trace-specific
 * properties (e.g., vsync IDs).
 */
export class FrameMapper {
  /** Value used to narrow time-based searches of corresponding trace entries */
  private static readonly MAX_UI_PIPELINE_LATENCY_NS = 2000000000n; // 2 seconds

  constructor(
    private readonly traces: Traces,
    private readonly vsyncIdQueryFactory?: (
      trace: Trace<unknown>,
    ) => CustomQuery<bigint[]>,
  ) {}

  async computeMapping() {
    this.pickMostReliableTraceAndSetInitialFrameInfo();
    await this.propagateFrameInfoToOtherTraces();
  }

  private pickMostReliableTraceAndSetInitialFrameInfo() {
    const TRACES_IN_PREFERENCE_ORDER = [
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ];

    const type = TRACES_IN_PREFERENCE_ORDER.find(
      (type) => this.traces.getTrace(type) !== undefined,
    );
    if (type === undefined) {
      return;
    }

    const trace = assertDefined(this.traces.getTrace(type));
    const frameMapBuilder = new FrameMapBuilder(
      trace.lengthEntries,
      trace.lengthEntries,
    );

    for (let i = 0; i < trace.lengthEntries; ++i) {
      frameMapBuilder.setFrames(i, {start: i, end: i + 1});
    }

    const frameMap = frameMapBuilder.build();
    trace.setFrameInfo(frameMap, frameMap.getFullTraceFramesRange());
  }

  private async propagateFrameInfoToOtherTraces() {
    await this.tryPropagateMapping(
      TraceType.SCREEN_RECORDING,
      TraceType.SURFACE_FLINGER,
      this.propagateFromScreenRecordingToSurfaceFlinger.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.SURFACE_FLINGER,
      TraceType.TRANSACTIONS,
      this.propagateFromSurfaceFlingerToTraceWithVsyncIds.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.SURFACE_FLINGER,
      TraceType.VIEW_CAPTURE,
      this.propagateFromSurfaceFlingerToViewCapture.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.SURFACE_FLINGER,
      TraceType.INPUT_EVENT_MERGED,
      this.propagateFromSurfaceFlingerToTraceWithVsyncIds.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.TRANSACTIONS,
      TraceType.WINDOW_MANAGER,
      this.propagateFromTransactionsToWindowManager.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.WINDOW_MANAGER,
      TraceType.PROTO_LOG,
      this.propagateFromWindowManagerToProtoLog.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.WINDOW_MANAGER,
      TraceType.INPUT_METHOD_CLIENTS,
      this.propagateFromWindowManagerToIme.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.WINDOW_MANAGER,
      TraceType.INPUT_METHOD_MANAGER_SERVICE,
      this.propagateFromWindowManagerToIme.bind(this),
    );
    await this.tryPropagateMapping(
      TraceType.WINDOW_MANAGER,
      TraceType.INPUT_METHOD_SERVICE,
      this.propagateFromWindowManagerToIme.bind(this),
    );
  }

  private async propagateFromScreenRecordingToSurfaceFlinger(
    screenRecording: Trace<unknown>,
    surfaceFlinger: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    screenRecording.forEachEntry((srcEntry) => {
      const startSearchTime = srcEntry
        .getTimestamp()
        .add(-FrameMapper.MAX_UI_PIPELINE_LATENCY_NS);
      const endSearchTime = srcEntry.getTimestamp();
      const matches = surfaceFlinger.sliceTime(startSearchTime, endSearchTime);
      if (matches.lengthEntries > 0) {
        const dstEntry = matches.getEntry(matches.lengthEntries - 1);
        frameMapBuilder.setFrames(
          dstEntry.getIndex(),
          srcEntry.getFramesRange(),
        );
      }
    });
  }

  private async propagateFromSurfaceFlingerToTraceWithVsyncIds(
    surfaceFlinger: Trace<unknown>,
    traceWithVsyncIds: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    if (!this.vsyncIdQueryFactory) return;

    const entries = await traceWithVsyncIds.customQuery(
      this.vsyncIdQueryFactory(traceWithVsyncIds),
    );

    const surfaceFlingerEntries = await surfaceFlinger.customQuery(
      this.vsyncIdQueryFactory(surfaceFlinger),
    );

    const vsyncIdToFrames = new Map<bigint, FramesRange>();

    surfaceFlingerEntries.forEach((vsyncId, index) => {
      const srcEntry = surfaceFlinger.getEntry(index);
      const srcFrames = srcEntry.getFramesRange();
      if (!srcFrames || vsyncId === -1n || vsyncId === 0n) {
        return;
      }
      let frames = vsyncIdToFrames.get(vsyncId);
      if (!frames) {
        frames = {start: Number.MAX_VALUE, end: Number.MIN_VALUE};
      }
      frames.start = Math.min(frames.start, srcFrames.start);
      frames.end = Math.max(frames.end, srcFrames.end);
      vsyncIdToFrames.set(vsyncId, frames);
    });

    entries.forEach((vsyncId, index) => {
      const dstEntry = traceWithVsyncIds.getEntry(index);
      const frames = vsyncIdToFrames.get(vsyncId);
      if (frames === undefined) {
        return;
      }
      frameMapBuilder.setFrames(dstEntry.getIndex(), frames);
    });
  }

  private async propagateFromSurfaceFlingerToViewCapture(
    surfaceFlinger: Trace<unknown>,
    viewCapture: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    surfaceFlinger.forEachEntry((srcEntry) => {
      const dstEntry = viewCapture.findLastLowerEntry(srcEntry.getTimestamp());
      if (!dstEntry) {
        return;
      }
      frameMapBuilder.setFrames(dstEntry.getIndex(), srcEntry.getFramesRange());
    });
  }

  private async propagateFromTransactionsToWindowManager(
    transactions: Trace<unknown>,
    windowManager: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    let prevWindowManagerEntry: TraceEntry<unknown> | undefined;
    windowManager.forEachEntry((windowManagerEntry) => {
      if (prevWindowManagerEntry) {
        const matches = transactions.sliceTime(
          prevWindowManagerEntry.getTimestamp(),
          windowManagerEntry.getTimestamp(),
        );
        frameMapBuilder.setFrames(
          prevWindowManagerEntry.getIndex(),
          matches.getFramesRange(),
        );
      }
      prevWindowManagerEntry = windowManagerEntry;
    });

    if (windowManager.lengthEntries > 0) {
      const lastWindowManagerEntry = windowManager.getEntry(-1);
      const startSearchTime = lastWindowManagerEntry.getTimestamp();
      const endSearchTime = startSearchTime.add(
        FrameMapper.MAX_UI_PIPELINE_LATENCY_NS,
      );
      const matches = transactions.sliceTime(startSearchTime, endSearchTime);
      frameMapBuilder.setFrames(
        lastWindowManagerEntry.getIndex(),
        matches.getFramesRange(),
      );
    }
  }

  private async propagateFromWindowManagerToProtoLog(
    windowManager: Trace<unknown>,
    protoLog: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    windowManager.forEachEntry((prevSrcEntry) => {
      const srcEntryIndex = prevSrcEntry.getIndex() + 1;
      const srcEntry =
        srcEntryIndex < windowManager.lengthEntries
          ? windowManager.getEntry(srcEntryIndex)
          : undefined;
      if (srcEntry === undefined) {
        return;
      }
      const startSearchTime = prevSrcEntry.getTimestamp().add(1n);
      const endSearchTime = srcEntry.getTimestamp().add(1n);
      const matches = protoLog.sliceTime(startSearchTime, endSearchTime);
      matches.forEachEntry((dstEntry) => {
        frameMapBuilder.setFrames(
          dstEntry.getIndex(),
          srcEntry.getFramesRange(),
        );
      });
    });

    if (windowManager.lengthEntries > 0) {
      const firstEntry = windowManager.getEntry(0);
      const startSearchTime = firstEntry
        .getTimestamp()
        .add(-FrameMapper.MAX_UI_PIPELINE_LATENCY_NS);
      const endSearchTime = firstEntry.getTimestamp().add(1n);
      const matches = protoLog.sliceTime(startSearchTime, endSearchTime);
      matches.forEachEntry((dstEntry) => {
        frameMapBuilder.setFrames(
          dstEntry.getIndex(),
          firstEntry.getFramesRange(),
        );
      });
    }
  }

  private async propagateFromWindowManagerToIme(
    windowManager: Trace<unknown>,
    ime: Trace<unknown>,
    frameMapBuilder: FrameMapBuilder,
  ) {
    // Value used to narrow time-based searches of corresponding WindowManager
    // entries
    const MAX_TIME_DIFFERENCE_NS = 200000000n; // 200 ms

    const abs = (n: bigint): bigint => (n < 0n ? -n : n);

    ime.forEachEntry((dstEntry) => {
      const srcEntry = windowManager.findClosestEntry(dstEntry.getTimestamp());
      if (!srcEntry) {
        return;
      }
      const timeDifferenceNs = abs(
        srcEntry.getTimestamp().getValueNs() -
          dstEntry.getTimestamp().getValueNs(),
      );
      if (timeDifferenceNs > MAX_TIME_DIFFERENCE_NS) {
        return;
      }
      frameMapBuilder.setFrames(dstEntry.getIndex(), srcEntry.getFramesRange());
    });
  }

  private async tryPropagateMapping(
    srcTraceType: TraceType,
    dstTraceType: TraceType,
    mappingLogic: (
      srcTrace: Trace<unknown>,
      dstTrace: Trace<unknown>,
      frameMapBuilder: FrameMapBuilder,
    ) => Promise<void>,
  ) {
    const srcTrace = this.traces.getTrace(srcTraceType);
    if (!srcTrace || !srcTrace.hasFrameInfo()) {
      return;
    }

    const promises = this.traces
      .getTraces(dstTraceType)
      .map(async (dstTrace) => {
        const srcRange = srcTrace.getFramesRange();
        if (srcRange === undefined) {
          // only propagate valid mapping from source
          return;
        }
        const frameMapBuilder = new FrameMapBuilder(
          dstTrace.lengthEntries,
          srcRange.end,
        );

        await mappingLogic(srcTrace, dstTrace, frameMapBuilder);

        const frameMap = frameMapBuilder.build();
        const range = frameMap.getFullTraceFramesRange();
        if (range === undefined) {
          // only propagate valid mapping after custom mapping logic
          return;
        }
        dstTrace.setFrameInfo(frameMap, range);
      });

    await Promise.all(promises);
  }
}

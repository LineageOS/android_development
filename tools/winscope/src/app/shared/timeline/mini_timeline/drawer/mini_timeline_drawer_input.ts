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

import {TimelineSegment} from '@app/shared/timeline/common/segment';
import {convertLifecycle, getLifecycleForTransition,} from '@app/shared/timeline/common/transition_timeline_helpers';
import {TimeRange, Timestamp} from '@common/time/time';
import {Trace, TraceEntry} from '@trace_api/trace';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {TimelineData} from '@ui/timeline/timeline_data';

import {MiniCanvasDrawerData, TimelineTrace, TimelineTraces,} from './mini_canvas_drawer_data';
import {RenderedRange} from './rendered_range';
import {Transformer} from './transformer';

interface MiniTimelineDrawerInputCache {
  zoomRange: TimeRange;
  mapToRange: RenderedRange;
  traces: Map < Trace<unknown>, {
    points: number[];
    segments: Array<TimelineSegment<RenderedRange>>;
  }
  > ;
}

/**
 * Input data for the mini timeline drawer.
 */
export class MiniTimelineDrawerInput {
  private static cache?: MiniTimelineDrawerInputCache;

  constructor(
      public fullRange: TimeRange,
      public selectedPosition: Timestamp,
      public selection: TimeRange,
      public zoomRange: TimeRange,
      public traces: Array<Trace<unknown>>,
      public timelineData: TimelineData,
      public bookmarks: readonly Timestamp[],
      public isDarkMode: boolean,
  ) {}

  transform(mapToRange: RenderedRange): MiniCanvasDrawerData {
    const transformer = new Transformer(
        this.zoomRange,
        mapToRange,
        this.timelineData.getTimestampConverter(),
    );

    return new MiniCanvasDrawerData(
        transformer.transform(this.selectedPosition),
        {
          from: transformer.transform(this.selection.from),
          to: transformer.transform(this.selection.to),
        },
        () => {
          return this.transformTracesTimestamps(transformer, mapToRange);
        },
        transformer,
        this.transformBookmarks(transformer),
    );
  }

  private async transformTracesTimestamps(
      transformer: Transformer,
      mapToRange: RenderedRange,
      ): Promise<TimelineTraces> {
    const transformedTraceSegments = new Map<Trace<unknown>, TimelineTrace>();
    const cachedTraces = this.getCachedTraces(mapToRange);

    this.traces.forEach((trace) => {
      const activeEntry = this.timelineData.findCurrentEntryFor(trace);

      if (trace.type === TraceType.TRANSITION) {
        // Transition trace is a special case, with entries with time ranges
        const timeline = this.transformTransitionTraceTimestamps(
            transformer,
            trace as Trace<HierarchyTreeNode>,
            activeEntry as TraceEntry<HierarchyTreeNode>| undefined,
        );
        transformedTraceSegments.set(trace, timeline);
      } else {
        let cachedTrace = cachedTraces.get(trace);
        if (!cachedTrace) {
          cachedTrace = this.transformTraceTimestmaps(
              transformer,
              trace as Trace<HierarchyTreeNode>,
          );
          cachedTraces.set(trace, cachedTrace);
        }

        let activePoint: number|undefined;
        if (activeEntry) {
          activePoint = transformer.transform(activeEntry.getTimestamp());
        }

        const points = activePoint !== undefined ?
            cachedTrace.points.filter((p) => p !== activePoint) :
            cachedTrace.points;

        transformedTraceSegments.set(trace, {
          points,
          activePoint,
          segments: cachedTrace.segments,
          activeSegments: [],
        });
      }
    });

    return transformedTraceSegments;
  }

  private transformTransitionTraceTimestamps(
      transformer: Transformer,
      trace: Trace<HierarchyTreeNode>,
      activeEntry: TraceEntry<HierarchyTreeNode>|undefined,
      ): TimelineTrace {
    const segments =
        trace
            .mapEntry<Array<TimelineSegment<RenderedRange>>>(
                (entry) =>
                    (entry !== activeEntry ?
                         this.transformTransitionEntry(transformer, entry) :
                         []))
            .flat();
    const activeSegments = activeEntry ?
        this.transformTransitionEntry(transformer, activeEntry) :
        [];
    return {
      segments,
      activeSegments,
      points: [],
      activePoint: undefined,
    };
  }

  private transformBookmarks(transformer: Transformer): number[] {
    return this.bookmarks.map(
        (bookmarkedTimestamp) => transformer.transform(bookmarkedTimestamp),
    );
  }

  private transformTransitionEntry(
      transformer: Transformer,
      entry: TraceEntry<HierarchyTreeNode>,
      ): Array<TimelineSegment<RenderedRange>> {
    const transition: HierarchyTreeNode|undefined =
        this.timelineData.getTransitionEntries().at(entry.getIndex());
    if (!transition) {
      return [];
    }

    const lifecycle = getLifecycleForTransition(
        transition,
        this.selection,
        this.timelineData.getTimestampConverter(),
    );

    if (!lifecycle) {
      return [];
    }

    const convertStageStrategy = (stage: TimelineSegment<TimeRange>) => {
      return {
        from: transformer.transform(stage.segment.from),
        to: transformer.transform(stage.segment.to),
      };
    };

    const totalDurationStrategy = (
        stages: Array<TimelineSegment<RenderedRange>>,
        ) => {
      const firstStage = stages[0];
      const lastStage = stages[stages.length - 1];
      return {
        from: firstStage.segment.from,
        to: lastStage.segment.to,
      };
    };

    const lifecycleToRender = convertLifecycle(
        convertStageStrategy,
        totalDurationStrategy,
        lifecycle,
    );
    return lifecycleToRender.stages;
  }

  private transformTraceTimestmaps(
      transformer: Transformer,
      trace: Trace<unknown>,
      ): {points: number[]; segments: Array<TimelineSegment<RenderedRange>>} {
    const allPoints: number[] = [];
    trace.forEachEntry((entry) => {
      allPoints.push(transformer.transform(entry.getTimestamp()));
    });
    return this.combineOverlappingPoints(allPoints, 5);
  }

  private combineOverlappingPoints(
      allPoints: number[],
      pointWidth: number,
  ) {
    const points: number[] = [];
    const segments: TimelineSegment<RenderedRange>[] = [];
    const halfPointWidth = pointWidth / 2;

    let currSegmentStart: number|undefined;
    let currSegmentEnd: number|undefined;

    const tryAddSegment =
        () => {
          if (currSegmentStart !== undefined && currSegmentEnd !== undefined) {
            points.pop();
            segments.push({
              segment: {
                from: currSegmentStart - halfPointWidth,
                to: currSegmentEnd + halfPointWidth,
              },
              unknownStart: false,
              unknownEnd: false,
            });
            currSegmentStart = undefined;
            currSegmentEnd = undefined;
          }
        }

    for (const point of allPoints) {
      const prevPoint = currSegmentEnd ?? points.at(points.length - 1);
      if (prevPoint !== undefined &&
          prevPoint + halfPointWidth > point - halfPointWidth) {
        if (currSegmentStart === undefined) {
          currSegmentStart = prevPoint;
        }
        currSegmentEnd = point;
      } else {
        tryAddSegment();
        points.push(point);
      }
    }
    tryAddSegment();

    return {points, segments};
  }

  private getCachedTraces(mapToRange: RenderedRange) {
    if (!MiniTimelineDrawerInput.cache ||
        !MiniTimelineDrawerInput.cache.zoomRange.isEqual(this.zoomRange) ||
        MiniTimelineDrawerInput.cache.mapToRange.from !== mapToRange.from ||
        MiniTimelineDrawerInput.cache.mapToRange.to !== mapToRange.to) {
      MiniTimelineDrawerInput.cache = {
        zoomRange: this.zoomRange,
        mapToRange,
        traces: new Map(),
      };
    }
    return MiniTimelineDrawerInput.cache.traces;
  }
}

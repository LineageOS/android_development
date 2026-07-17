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

import {Timestamp} from '@common/time/time';
import {WinscopeEvent} from '@messaging/winscope_event';
import {TraceEntry} from '@trace_api/trace';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {LogFieldValue} from '@ui/shared/log/ui_data_log';
import {CrossTraceLinkDef} from '@ui/shared/viewers/cross_trace_link';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

/**
 * A class that builds clickable properties for log table entries.
 */
export class LogClickablePropertyBuilder {
  constructor(
    linkDefs: CrossTraceLinkDef[],
    private readonly traces: Traces,
    private readonly emitEvent: (event: WinscopeEvent) => Promise<void>,
    private readonly crossTraceLinkResolver = new CrossTraceLinkResolver(
      linkDefs,
    ),
  ) {}

  tryMakeClickable(
    name: string,
    value: number | string | undefined,
    traceEntry: TraceEntry<unknown>,
  ): LogFieldValue | undefined {
    if (value === undefined || value === 'N/A' || value === '') {
      return value;
    }
    const link = this.crossTraceLinkResolver.resolveLink(name, value);
    if (!link) {
      return value;
    }

    const position = TracePosition.fromTraceEntry(traceEntry);
    const events = link.emitEvents(this.traces, position);
    const event = events.find(
      (e): e is TabbedViewSwitchRequest => e instanceof TabbedViewSwitchRequest,
    );
    if (!event) {
      return value;
    }

    const targetTrace = event.newActiveTrace;
    if (!targetTrace || targetTrace.lengthEntries === 0) {
      return value;
    }

    const range = targetTrace.getTimestampRange();
    if (!range || !range.containsTimestamp(traceEntry.getTimestamp())) {
      return value;
    }

    return [
      {
        propertyValue: String(value),
        tooltip: link.mappedName,
        onClick: async () => {
          for (const event of events) {
            await this.emitEvent(event);
          }
        },
      },
    ];
  }
}

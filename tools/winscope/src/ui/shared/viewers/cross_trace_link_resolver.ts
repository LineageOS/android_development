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

import {WinscopeEvent} from '@messaging/winscope_event';
import {TracePosition} from '@trace_api/trace_position';
import {Traces} from '@trace_api/traces';
import {PropertyValue} from '@tree_node/property_tree_node';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {CrossTraceLinkDef} from './cross_trace_link';

/**
 * A resolver for cross trace links.
 */
export interface ResolvedCrossTraceLink {
  emitEvents: (traces: Traces, position?: TracePosition) => WinscopeEvent[];
  mappedName?: string;
}

/**
 * A cross trace link resolver which handles tree node click events across
 * cross-trace link definitions.
 */
export class CrossTraceLinkResolver {
  constructor(private readonly linkDefs: CrossTraceLinkDef[]) {}

  resolveLink(
    propertyName: string,
    propertyValue: PropertyValue | undefined,
    node?: UiPropertyTreeNode,
  ): ResolvedCrossTraceLink | undefined {
    const matchingLink = this.linkDefs.find((link) => {
      return link.match(propertyName, propertyValue, node);
    });
    if (!matchingLink) {
      return undefined;
    }
    return {
      emitEvents: (traces: Traces, position?: TracePosition) =>
        matchingLink.emitEvents(traces, propertyName, propertyValue, position),
      mappedName: matchingLink.displayText?.(propertyName, propertyValue),
    };
  }
}

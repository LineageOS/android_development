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
import {TraceEntryMetadata, TracePositionUpdate} from '@trace_api/trace_events';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {PropertyValue} from '@tree_node/property_tree_node';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

/**
 * Interface configuring a single cross-trace linkage definition.
 * Used to match a property to a property from another trace, enabling
 * cross-trace navigation between the two traces.
 */
export declare interface CrossTraceLinkDef {
  /**
   * Predicate that determines if the given property should be defined with a
   * cross-trace link.
   * @param name The name of the property.
   * @param value The value of the property.
   * @returns true if the property matches link condition, else false.
   */
  match: (
    name: string,
    value: PropertyValue | undefined,
    node?: UiPropertyTreeNode,
  ) => boolean;

  /**
   * Factory function that emits tabbed view switch request events if the
   * matching trace payload exists.
   * @param traces The available traces context across the Winscope timeline.
   * @param name The name of the property.
   * @param value The value of the property.
   * @param position Optional TracePosition to propagate upon switching.
   * @returns WinscopeEvents capable of transferring viewer focus, or undefined
   *     if the target trace is missing.
   */
  emitEvents: (
    traces: Traces,
    name: string,
    value: PropertyValue | undefined,
    position?: TracePosition,
  ) => WinscopeEvent[];

  /**
   * Optional custom formatting display text representation for the matching
   * tree node value.
   * @param name The name of the property.
   * @param value The value of the property.
   * @returns The optional resolved display text string.
   */
  displayText?: (
    name: string,
    value: PropertyValue | undefined,
  ) => string | undefined;

  /**
   * Whether to display the display text as a tooltip instead of next to the
   * property value.
   */
  readonly displayAsTooltip: boolean;
}

/**
 * Class representing a property-based cross-trace link.
 * Used to easily create cross-trace links based on a specific list of matching
 * property tree keys.
 * @param propertyNames The list of property names to match.
 * @param targetTraceType The trace type of the target trace.
 * @param metadataProperty The property to send to the target trace.
 * @param mapToName An optional map of property values to display names.
 */
export class PropertyNameCrossTraceLink implements CrossTraceLinkDef {
  constructor(
    private readonly propertyNames: string[],
    private readonly targetTraceType: TraceType,
    private readonly metadataProperty: string,
    private readonly mapToName?: Map<number, string>,
    private readonly valuePredicate: (value: PropertyValue) => boolean = (
      value,
    ) => true,
    readonly displayAsTooltip = false,
  ) {}

  match(name: string, value: PropertyValue | undefined): boolean {
    if (!this.propertyNames.includes(name)) {
      return false;
    }
    if (value === undefined) {
      return false;
    }
    return this.valuePredicate(value);
  }

  emitEvents(
    traces: Traces,
    name: string,
    value: PropertyValue | undefined,
    position?: TracePosition,
  ): WinscopeEvent[] {
    const trace = traces.getTrace(this.targetTraceType);
    if (!trace || value === undefined) {
      return [];
    }

    const result: WinscopeEvent[] = [];

    if (position) {
      result.push(new TracePositionUpdate(position, true));
    }

    const metadata: TraceEntryMetadata = {
      [this.metadataProperty]: value,
    };
    result.push(new TabbedViewSwitchRequest(trace, metadata));
    return result;
  }

  displayText(
    name: string,
    value: PropertyValue | undefined,
  ): string | undefined {
    if (this.mapToName && value !== undefined) {
      return this.mapToName.get(Number(value));
    }
    return undefined;
  }
}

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
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {PropertyValue} from '@tree_node/property_tree_node';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {CrossTraceLinkDef} from '@ui/shared/viewers/cross_trace_link';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

export class HashCodeCrossTraceLink implements CrossTraceLinkDef {
  readonly displayAsTooltip = false;

  match(
    name: string,
    value: PropertyValue | undefined,
    node?: UiPropertyTreeNode,
  ): boolean {
    if (name !== 'hashCode' || value === undefined) {
      return false;
    }
    if (node) {
      const parts = node.id.split('.');
      const parentId = parts.at(-2);
      if (parentId) {
        const parentName = parentId.split(' ').at(-1);
        if (
          parentName &&
          ['surfaceControl', 'leash', 'capturedLeash', 'startLeash'].includes(
            parentName,
          )
        ) {
          return false;
        }
      }
      const hex = (Number(value) ?? 0).toString(16);
      if (node.id.split(' ').at(1) === hex) {
        return false;
      }
    }
    return true;
  }

  emitEvents(
    traces: Traces,
    name: string,
    value: PropertyValue | undefined,
  ): WinscopeEvent[] {
    const trace = traces.getTrace(TraceType.WINDOW_MANAGER);
    if (!trace || value === undefined) {
      return [];
    }
    return [
      new TabbedViewSwitchRequest(trace, {
        'wmToken': value.toString(),
      }),
    ];
  }
}

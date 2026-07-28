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
import {FixedStringFormatter} from '@trace/formatters';
import {Traces} from '@trace_api/traces';
import {Operation} from '@tree_node/operation';
import {PropertyValue} from '@tree_node/property_tree_node';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {CrossTraceLinkDef} from '@ui/shared/viewers/cross_trace_link';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

/**
 * An operation that adds cross trace links to a property tree.
 *
 * This operation iterates through the property tree and adds cross trace links
 * to the properties that match the link definitions. It also formats the
 * property value to include the mapped name if it is defined.
 */
export class AddCrossTraceLinks implements Operation<UiPropertyTreeNode> {
  constructor(
    private readonly linkDefs: CrossTraceLinkDef[],
    private readonly traces: Traces,
    private readonly currentTimestampProvider: () => Timestamp | undefined,
  ) {}

  apply(tree: UiPropertyTreeNode): void {
    const timestamp = this.currentTimestampProvider();

    tree.forEachNodeDfs((node) => {
      const name = node.name;
      const value = node.getValue();
      if (value === undefined) {
        return;
      }

      for (const link of this.linkDefs) {
        const isMatch = link.match(name, value, node);
        if (!isMatch) {
          continue;
        }

        const outOfRange = this.isOutOfRange(link, name, value, timestamp);
        const title = link.displayText?.(name, value);
        if (title) {
          if (link.displayAsTooltip) {
            node.setTooltip(title);
          } else {
            const formattedValue = node.formattedValue() || value.toString();
            node.setFormatter(
              new FixedStringFormatter(`${formattedValue} - ${title}`),
            );
          }
        }
        if (!outOfRange) {
          node.setCanPropagate(true);
        }

        break;
      }
    });
  }

  private isOutOfRange(
    link: CrossTraceLinkDef,
    name: string,
    value: PropertyValue | undefined,
    timestamp: Timestamp | undefined,
  ): boolean {
    if (timestamp === undefined) {
      return false;
    }

    const events = link.emitEvents(this.traces, name, value);
    const targetTrace = events.find(
      (e): e is TabbedViewSwitchRequest => e instanceof TabbedViewSwitchRequest,
    )?.newActiveTrace;
    if (!targetTrace) {
      return false;
    }

    const range = targetTrace.getTimestampRange();
    return !range || !range.containsTimestamp(timestamp);
  }
}

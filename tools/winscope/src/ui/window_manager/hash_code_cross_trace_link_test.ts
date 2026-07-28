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

import {assertDefined} from '@common/assert';
import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';
import {HashCodeCrossTraceLink} from './hash_code_cross_trace_link';

describe('HashCodeCrossTraceLink', () => {
  let link: HashCodeCrossTraceLink;

  beforeEach(() => {
    link = new HashCodeCrossTraceLink();
  });

  describe('match', () => {
    it('returns false if name is not hashCode', () => {
      const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
          .setRootId('test')
          .setName('notHashCode')
          .setValue(123)
          .build(),
      );
      expect(link.match('notHashCode', 123, node)).toBeFalse();
    });

    it('returns false if value is undefined', () => {
      const node = UiPropertyTreeNode.from(
        new PropertyTreeBuilder()
          .setRootId('test')
          .setName('hashCode')
          .setValue(undefined)
          .build(),
      );
      expect(link.match('hashCode', undefined, node)).toBeFalse();
    });

    it('returns false if parent is a layer field', () => {
      const layerFields = [
        'surfaceControl',
        'leash',
        'capturedLeash',
        'startLeash',
      ];
      for (const field of layerFields) {
        const root = new PropertyTreeBuilder()
          .setRootId('root')
          .setName('root')
          .setChildren([
            {
              name: field,
              children: [{name: 'hashCode', value: 123}],
            },
          ])
          .build();
        const hashCodeNode = getHashCodeNode(root);
        expect(link.match('hashCode', 123, hashCodeNode)).toBeFalse();
      }
    });

    it('returns false if it links to itself', () => {
      const root = new PropertyTreeBuilder()
        .setRootId('test 1f3454e title')
        .setName('root')
        .setChildren([{name: 'hashCode', value: 32720206}])
        .build();
      const hashCodeNode = getHashCodeNode(root);
      expect(link.match('hashCode', 32720206, hashCodeNode)).toBeFalse();
    });

    it('returns true if valid link', () => {
      const root = new PropertyTreeBuilder()
        .setRootId('test 1f3454e title')
        .setName('root')
        .setChildren([{name: 'hashCode', value: 12345}])
        .build();
      const hashCodeNode = getHashCodeNode(root);
      expect(link.match('hashCode', 12345, hashCodeNode)).toBeTrue();
    });

    it('returns true if valid link and no space in root ID', () => {
      const root = new PropertyTreeBuilder()
        .setRootId('test')
        .setName('root')
        .setChildren([{name: 'hashCode', value: 12345}])
        .build();
      const hashCodeNode = getHashCodeNode(root);
      expect(link.match('hashCode', 12345, hashCodeNode)).toBeTrue();
    });

    function getHashCodeNode(root: PropertyTreeNode): UiPropertyTreeNode {
      return UiPropertyTreeNode.from(
        assertDefined(root.findDfs((n) => n.name === 'hashCode')),
      );
    }
  });

  describe('emitEvents', () => {
    it('returns empty array if trace is missing', () => {
      const traces = new Traces();
      expect(link.emitEvents(traces, 'hashCode', 123)).toEqual([]);
    });

    it('returns empty array if value is undefined', () => {
      const traces = new Traces();
      const wmTrace = new TraceBuilder<any>()
        .setType(TraceType.WINDOW_MANAGER)
        .setTimestamps([makeRealTimestamp(100n)])
        .build();
      traces.addTrace(wmTrace);
      expect(link.emitEvents(traces, 'hashCode', undefined)).toEqual([]);
    });

    it('emits TabbedViewSwitchRequest with wmToken', () => {
      const traces = new Traces();
      const wmTrace = new TraceBuilder<any>()
        .setType(TraceType.WINDOW_MANAGER)
        .setTimestamps([makeRealTimestamp(100n)])
        .build();
      traces.addTrace(wmTrace);

      const events = link.emitEvents(traces, 'hashCode', 123);
      expect(events.length).toBe(1);
      const event = events[0] as TabbedViewSwitchRequest;
      expect(event).toBeInstanceOf(TabbedViewSwitchRequest);
      expect(event.newActiveTrace).toBe(wmTrace);
      expect(event.metadata).toEqual({'wmToken': '123'});
    });
  });
});

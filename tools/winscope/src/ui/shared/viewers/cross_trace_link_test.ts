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

import {TracePositionUpdate} from '@trace_api/trace_events';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';
import {PropertyNameCrossTraceLink} from './cross_trace_link';

describe('PropertyNameCrossTraceLink', () => {
  const mockSfTrace = jasmine.createSpyObj('Trace', ['getEntries']);
  const mockTraces = jasmine.createSpyObj('Traces', ['getTrace']);
  mockTraces.getTrace.and.callFake((type: TraceType) => {
    if (type === TraceType.SURFACE_FLINGER) return mockSfTrace;
    return undefined;
  });

  describe('match', () => {
    const link = new PropertyNameCrossTraceLink(
      ['layerId'],
      TraceType.SURFACE_FLINGER,
      'sfLayerId',
    );

    it('matches property name', () => {
      expect(link.match('layerId', 123)).toBeTrue();
    });

    it('return false for property name not in list', () => {
      expect(link.match('otherProp', 123)).toBeFalse();
    });

    it('handles requireMapMatch option', () => {
      const map = new Map<number, string>([[123, 'Layer123']]);
      const linkWithRequireMap = new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        map,
        true,
      );
      expect(linkWithRequireMap.match('layerId', 123)).toBeTrue();
      expect(linkWithRequireMap.match('layerId', 999)).toBeFalse();
      expect(linkWithRequireMap.match('layerId', undefined)).toBeFalse();
    });
  });

  describe('emitEvents', () => {
    const link = new PropertyNameCrossTraceLink(
      ['layerId'],
      TraceType.SURFACE_FLINGER,
      'sfLayerId',
    );

    it('emits TabbedViewSwitchRequest', () => {
      const events = link.emitEvents(mockTraces, 'layerId', 123);
      expect(events.length).toEqual(1);
      const event = events[0] as TabbedViewSwitchRequest;
      expect(event).toBeDefined();
      expect(event.newActiveTrace).toBe(mockSfTrace);
      expect(event.metadata).toEqual({sfLayerId: 123});
    });

    it('returns empty array if target trace is missing', () => {
      const mockTracesWithoutSf = jasmine.createSpyObj('Traces', ['getTrace']);
      mockTracesWithoutSf.getTrace.and.returnValue(undefined);
      const events = link.emitEvents(mockTracesWithoutSf, 'layerId', 123);
      expect(events).toEqual([]);
    });

    it('returns empty array if value is undefined', () => {
      const events = link.emitEvents(mockTraces, 'layerId', undefined);
      expect(events).toEqual([]);
    });

    it('includes TracePositionUpdate if position is provided', () => {
      const mockPosition = jasmine.createSpyObj('TracePosition', ['isEqual']);
      const events = link.emitEvents(mockTraces, 'layerId', 123, mockPosition);
      expect(events.length).toEqual(2);
      expect(events[0]).toBeInstanceOf(TracePositionUpdate);
      expect(events[1]).toBeInstanceOf(TabbedViewSwitchRequest);
    });
  });

  describe('displayText', () => {
    const map = new Map<number, string>([[123, 'Layer123']]);
    const linkWithMap = new PropertyNameCrossTraceLink(
      ['layerId'],
      TraceType.SURFACE_FLINGER,
      'sfLayerId',
      map,
    );

    it('resolves mapped name for number value', () => {
      expect(linkWithMap.displayText('layerId', 123)).toEqual('Layer123');
    });

    it('resolves mapped name for bigint value', () => {
      expect(linkWithMap.displayText('layerId', 123n)).toEqual('Layer123');
    });

    it('resolves mapped name for string value', () => {
      expect(linkWithMap.displayText('layerId', '123')).toEqual('Layer123');
    });

    it('resolves mapped name for hex string value', () => {
      expect(linkWithMap.displayText('layerId', '0x7b')).toEqual('Layer123');
    });

    it('returns undefined for value missing in map', () => {
      expect(linkWithMap.displayText('layerId', 999)).toBeUndefined();
    });

    it('returns undefined if value is undefined', () => {
      expect(linkWithMap.displayText('layerId', undefined)).toBeUndefined();
    });

    it('returns undefined if no map provided', () => {
      const linkWithoutMap = new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
      );
      expect(linkWithoutMap.displayText('layerId', 123)).toBeUndefined();
    });
  });
});

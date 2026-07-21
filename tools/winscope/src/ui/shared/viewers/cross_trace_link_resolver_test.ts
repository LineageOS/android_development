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
import {CrossTraceLinkDef} from './cross_trace_link';
import {CrossTraceLinkResolver} from './cross_trace_link_resolver';

describe('CrossTraceLinkResolver', () => {
  const mockEvent: WinscopeEvent = jasmine.createSpyObj('WinscopeEvent', [
    'type',
  ]);

  const mockTraces = jasmine.createSpyObj('Traces', ['getTrace']);
  const mockPosition = jasmine.createSpyObj('TracePosition', ['isEqual']);

  it('resolves link if a definition matches', () => {
    const matchingDef: CrossTraceLinkDef = {
      match: (name, value) => name === 'matchProp' && value === 'matchVal',
      emitEvents: (traces, name, value, position) => {
        expect(traces).toBe(mockTraces);
        expect(name).toEqual('matchProp');
        expect(value).toEqual('matchVal');
        expect(position).toBe(mockPosition);
        return [mockEvent];
      },
      displayText: (name, value) => {
        expect(name).toEqual('matchProp');
        expect(value).toEqual('matchVal');
        return 'mappedName';
      },
      displayAsTooltip: false,
    };

    const resolver = new CrossTraceLinkResolver([matchingDef]);
    const link = resolver.resolveLink('matchProp', 'matchVal');
    expect(link).toBeDefined();
    expect(link?.mappedName).toEqual('mappedName');
    expect(link?.emitEvents(mockTraces, mockPosition)).toEqual([mockEvent]);
  });

  it('returns undefined if no definition matches', () => {
    const nonMatchingDef: CrossTraceLinkDef = {
      match: () => false,
      emitEvents: () => [],
      displayAsTooltip: false,
    };

    const resolver = new CrossTraceLinkResolver([nonMatchingDef]);
    const link = resolver.resolveLink('prop', 'val');
    expect(link).toBeUndefined();
  });

  it('resolves to first matching definition if multiple match', () => {
    const def1: CrossTraceLinkDef = {
      match: () => true,
      emitEvents: () => [mockEvent],
      displayText: () => 'def1',
      displayAsTooltip: false,
    };
    const def2: CrossTraceLinkDef = {
      match: () => true,
      emitEvents: () => [mockEvent],
      displayText: () => 'def2',
      displayAsTooltip: false,
    };

    const resolver = new CrossTraceLinkResolver([def1, def2]);
    const link = resolver.resolveLink('prop', 'val');
    expect(link?.mappedName).toEqual('def1');
  });

  it('resolves link with node', () => {
    const def1: CrossTraceLinkDef = {
      match: (_name, _value, node) => node !== undefined,
      emitEvents: () => [mockEvent],
      displayText: () => 'def1',
      displayAsTooltip: false,
    };

    const resolver = new CrossTraceLinkResolver([def1]);
    const link1 = resolver.resolveLink('prop', 'val', undefined);
    expect(link1).toBeUndefined();

    const node = jasmine.createSpyObj('UiPropertyTreeNode', ['']);
    const link2 = resolver.resolveLink('prop', 'val', node);
    expect(link2).toBeDefined();
  });
});

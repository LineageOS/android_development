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

import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {TimeRange, Timestamp} from '@common/time/time';
import {WinscopeEvent} from '@messaging/winscope_event';
import {Trace, TraceEntry} from '@trace_api/trace';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {ClickableProperty, LogFieldValue} from '@ui/shared/log/ui_data_log';
import {PropertyNameCrossTraceLink} from '@ui/shared/viewers/cross_trace_link';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';
import {LogClickablePropertyBuilder} from './log_clickable_property_builder';

describe('LogClickablePropertyBuilder', () => {
  let mockTraces: jasmine.SpyObj<Traces>;
  let mockTargetTrace: jasmine.SpyObj<Trace<unknown>>;
  let emitEventSpy: jasmine.Spy<(event: WinscopeEvent) => Promise<void>>;
  let resolver: LogClickablePropertyBuilder;
  let entry: jasmine.SpyObj<TraceEntry<unknown>>;

  beforeEach(() => {
    mockTargetTrace = jasmine.createSpyObj(
      'Trace',
      ['getEntry', 'getTimestampRange'],
      {type: TraceType.SURFACE_FLINGER, lengthEntries: 0},
    );

    mockTraces = jasmine.createSpyObj('Traces', ['getTrace']);
    mockTraces.getTrace.and.callFake(<T>(type: TraceType) => {
      if (type === TraceType.SURFACE_FLINGER) {
        return mockTargetTrace as Trace<T>;
      }
      return undefined;
    });

    emitEventSpy = jasmine.createSpy('emitEvent');

    const layerIdToName = new Map([[123, 'Layer123']]);
    const linkDefs = [
      new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        layerIdToName,
      ),
    ];

    resolver = new LogClickablePropertyBuilder(
      linkDefs,
      mockTraces,
      emitEventSpy,
    );

    const mockTrace = jasmine.createSpyObj('Trace', ['hasFrameInfo']);
    mockTrace.hasFrameInfo.and.returnValue(false);

    entry = jasmine.createSpyObj('TraceEntry', [
      'getTimestamp',
      'getFullTrace',
    ]);
    entry.getTimestamp.and.returnValue(makeRealTimestamp(100n));
    entry.getFullTrace.and.returnValue(mockTrace);
  });

  it('returns original value if no link matched', () => {
    const result = resolver.tryMakeClickable('unknownProp', 123, entry);
    expect(result).toEqual(123);
  });

  it('returns original value if value is invalid', () => {
    expect(
      resolver.tryMakeClickable('layerId', undefined, entry),
    ).toBeUndefined();
    expect(resolver.tryMakeClickable('layerId', 'N/A', entry)).toEqual('N/A');
    expect(resolver.tryMakeClickable('layerId', '', entry)).toEqual('');
  });

  it('returns original value if target trace is missing', () => {
    mockTraces.getTrace.and.returnValue(undefined);
    const result = resolver.tryMakeClickable('layerId', 123, entry);
    expect(result).toEqual(123);
  });

  it('returns original value if target trace is empty', () => {
    mockTargetTrace.getTimestampRange.and.returnValue(undefined);
    const result = resolver.tryMakeClickable('layerId', 123, entry);
    expect(result).toEqual(123);
  });

  it('returns original value if timestamp is out of bounds', () => {
    mockTargetTrace = jasmine.createSpyObj(
      'Trace',
      ['getEntry', 'getTimestampRange'],
      {type: TraceType.SURFACE_FLINGER, lengthEntries: 2},
    );
    mockTargetTrace.getTimestampRange.and.returnValue(
      new TimeRange(makeRealTimestamp(200n), makeRealTimestamp(300n)),
    );

    const result = resolver.tryMakeClickable('layerId', 123, entry); // entry timestamp is 100n
    expect(result).toEqual(123);
  });

  it('returns ClickableProperty if match and in bounds', async () => {
    mockTargetTrace = jasmine.createSpyObj(
      'Trace',
      ['getEntry', 'getTimestampRange'],
      {type: TraceType.SURFACE_FLINGER, lengthEntries: 2},
    );
    mockTargetTrace.getTimestampRange.and.returnValue(
      new TimeRange(makeRealTimestamp(50n), makeRealTimestamp(150n)),
    );

    const result = resolver.tryMakeClickable('layerId', 123, entry); // entry timestamp is 100n
    expect(Array.isArray(result)).toBeTrue();
    const clickables = result as ClickableProperty[];
    expect(clickables.length).toEqual(1);
    expect(clickables[0].propertyValue).toEqual('123');
    expect(clickables[0].tooltip).toBeDefined();

    await clickables[0].onClick();
    expect(emitEventSpy).toHaveBeenCalled();
    const event = emitEventSpy.calls.mostRecent().args[0];
    expect(event).toBeInstanceOf(TabbedViewSwitchRequest);
    const switchRequest = event as TabbedViewSwitchRequest;
    expect(switchRequest.newActiveTrace).toBe(mockTargetTrace);
    expect(switchRequest.metadata).toEqual({'sfLayerId': 123});
  });

  it('returns ClickableProperty even if no mappedName is defined', async () => {
    mockTargetTrace = jasmine.createSpyObj(
      'Trace',
      ['getEntry', 'getTimestampRange'],
      {type: TraceType.SURFACE_FLINGER, lengthEntries: 2},
    );
    mockTargetTrace.getTimestampRange.and.returnValue(
      new TimeRange(makeRealTimestamp(50n), makeRealTimestamp(150n)),
    );

    const linkDefs = [
      new PropertyNameCrossTraceLink(
        ['vsyncId'],
        TraceType.SURFACE_FLINGER,
        'vsyncId',
      ),
    ];
    const resolverWithoutMap = new LogClickablePropertyBuilder(
      linkDefs,
      mockTraces,
      emitEventSpy,
    );
    const result = resolverWithoutMap.tryMakeClickable('vsyncId', 456, entry);
    expect(Array.isArray(result)).toBeTrue();
    const clickables = result as ClickableProperty[];
    expect(clickables.length).toEqual(1);
    expect(clickables[0].propertyValue).toEqual('456');
    expect(clickables[0].tooltip).toBeUndefined();

    await clickables[0].onClick();
    expect(emitEventSpy).toHaveBeenCalled();
  });
});

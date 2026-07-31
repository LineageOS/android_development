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

import {TestBed} from '@angular/core/testing';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {QueryResult} from '@trace_processor/query_result';
import {TraceProcessor} from '@trace_processor/trace_processor';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';

import {
  ExternalTpConnection,
  ExternalTraceConnectionState,
} from './external_tp_connection';

describe('ExternalTpConnection', () => {
  let service: ExternalTpConnection;
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;
  let mockQueryResult: jasmine.SpyObj<QueryResult>;

  beforeAll(() => {
    setupTestEnvironment();
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ExternalTpConnection],
    });
    service = TestBed.inject(ExternalTpConnection);
    mockTraceProcessor = jasmine.createSpyObj('TraceProcessor', ['query']);
    mockQueryResult = jasmine.createSpyObj<QueryResult>('QueryResult', [
      'numRows',
    ]);
    spyOn(TraceProcessorFactory, 'initHttpRpcEngine');
    spyOn(TraceProcessorFactory, 'getSingleInstance').and.returnValue(
      mockTraceProcessor,
    );
    spyOn(TraceProcessorFactory, 'reset');
  });

  it('initializes with DISCONNECTED state', () => {
    expect(service.connectionState()).toBe(
      ExternalTraceConnectionState.DISCONNECTED,
    );
    expect(service.serverUrl()).toBeUndefined();
    expect(service.isLocalhost()).toBeFalse();
    expect(service.connectionError()).toBeUndefined();
  });

  it('connects successfully', async () => {
    mockTraceProcessor.query.and.returnValue(Promise.resolve(mockQueryResult));

    const connectPromise = service.connect('http://localhost:9001');

    expect(service.connectionState()).toBe(
      ExternalTraceConnectionState.CONNECTING,
    );
    expect(service.serverUrl()).toBe('http://localhost:9001');
    expect(service.isLocalhost()).toBeTrue();

    await connectPromise;

    expect(service.connectionState()).toBe(
      ExternalTraceConnectionState.CONNECTED,
    );
    expect(service.connectionError()).toBeUndefined();
  });

  it('handles connection error', async () => {
    mockTraceProcessor.query.and.returnValue(
      Promise.reject(new Error('Connection lost')),
    );

    const connectPromise = service.connect('http://localhost:9001');

    expect(service.connectionState()).toBe(
      ExternalTraceConnectionState.CONNECTING,
    );

    await expectAsync(connectPromise).toBeRejectedWithError('Connection lost');

    expect(service.connectionState()).toBe(ExternalTraceConnectionState.ERROR);
    expect(service.connectionError()).toBe('Connection lost');
  });

  it('disconnects correctly', () => {
    service.connect('http://localhost:9001');
    service.disconnect();

    expect(TraceProcessorFactory.reset).toHaveBeenCalled();
    expect(service.connectionState()).toBe(
      ExternalTraceConnectionState.DISCONNECTED,
    );
    expect(service.serverUrl()).toBeUndefined();
    expect(service.isLocalhost()).toBeFalse();
    expect(service.connectionError()).toBeUndefined();
  });

  it('identifies loopbacks correctly', () => {
    service.connect('http://127.0.0.1:9001');
    expect(service.isLocalhost()).toBeTrue();

    service.connect('http://[::1]:9001');
    expect(service.isLocalhost()).toBeTrue();

    service.connect('http://example.com:9001');
    expect(service.isLocalhost()).toBeFalse();
  });

  it('transitions to RECONNECTING state on unexpected disconnect and retries', async () => {
    jasmine.clock().install();
    try {
      let onDisconnectCallback: (() => void) | undefined;
      (TraceProcessorFactory.initHttpRpcEngine as jasmine.Spy).and.callFake(
        (url: string, onDisconnect?: () => void) => {
          onDisconnectCallback = onDisconnect;
        },
      );
      mockTraceProcessor.query.and.returnValue(
        Promise.resolve(mockQueryResult),
      );

      await service.connect('http://localhost:9001');
      expect(service.connectionState()).toBe(
        ExternalTraceConnectionState.CONNECTED,
      );
      expect(onDisconnectCallback).toBeDefined();

      // Simulate unexpected disconnect
      mockTraceProcessor.query.and.returnValue(
        Promise.reject(new Error('Connection lost')),
      );
      onDisconnectCallback!();

      expect(service.connectionState()).toBe(
        ExternalTraceConnectionState.RECONNECTING,
      );
      expect(service.connectionError()).toBeUndefined();

      // Fast-forward 3 seconds for the retry attempt
      jasmine.clock().tick(3000);
      await Promise.resolve(); // flush microtasks
      await Promise.resolve();
      await Promise.resolve();

      expect(service.connectionState()).toBe(
        ExternalTraceConnectionState.RECONNECTING,
      );

      // Now simulate successful reconnection
      mockTraceProcessor.query.and.returnValue(
        Promise.resolve(mockQueryResult),
      );
      jasmine.clock().tick(3000);
      await Promise.resolve(); // flush microtasks
      await Promise.resolve();
      await Promise.resolve();

      expect(service.connectionState()).toBe(
        ExternalTraceConnectionState.CONNECTED,
      );
    } finally {
      service.disconnect();
      jasmine.clock().uninstall();
    }
  });
});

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

import {MockWebSocket} from '@common/testing/mock_websocket';

import {HttpRpcEngine} from './http_rpc_engine';

describe('HttpRpcEngine', () => {
  let engine: HttpRpcEngine;
  let originalWebSocket: typeof WebSocket;

  beforeEach(() => {
    originalWebSocket = window.WebSocket;
    (window as unknown as {WebSocket: unknown}).WebSocket = MockWebSocket;
    MockWebSocket.instances = [];
    engine = new HttpRpcEngine('test-id', 'http://localhost:9001');
  });

  afterEach(() => {
    window.WebSocket = originalWebSocket;
  });

  it('can be instantiated', () => {
    expect(engine).toBeTruthy();
  });

  it('sends RPC request via WebSocket', async () => {
    const data = new Uint8Array([1, 2, 3]);
    // Trigger lazy connection
    engine.rpcSendRequestBytes(data);

    // Wait for connection to be open
    await new Promise((resolve) => setTimeout(resolve, 10));

    const mockWs = MockWebSocket.instances[0];
    expect(mockWs).toBeTruthy();

    const spySend = spyOn(mockWs, 'send');

    const nextData = new Uint8Array([4, 5, 6]);
    engine.rpcSendRequestBytes(nextData);

    expect(spySend).toHaveBeenCalledWith(nextData);
  });

  it('handles incoming messages', async () => {
    const chunks = [new Uint8Array([4, 5]), new Uint8Array([6, 7])];
    // Trigger lazy connection
    engine.rpcSendRequestBytes(new Uint8Array());

    // Wait for connection to be open
    await new Promise((resolve) => setTimeout(resolve, 10));

    const mockWs = MockWebSocket.instances[0];
    expect(mockWs).toBeTruthy();

    const spyOnRpcResponseBytes = spyOn(engine, 'onRpcResponseBytes');

    // Simulate incoming message
    const buffer1 = chunks[0].buffer.slice(
        chunks[0].byteOffset, chunks[0].byteOffset + chunks[0].byteLength);
    mockWs.onmessage({data: buffer1} as MessageEvent);

    expect(spyOnRpcResponseBytes).toHaveBeenCalledTimes(1);
    expect(spyOnRpcResponseBytes).toHaveBeenCalledWith(chunks[0]);
  });

  it('times out after 5 seconds', () => {
    jasmine.clock().install();
    MockWebSocket.shouldConnect = false;

    const timeoutEngine = new HttpRpcEngine(
        'test-id-timeout',
        'http://localhost:9001',
    );
    // Trigger lazy connection and timeout timer
    timeoutEngine.rpcSendRequestBytes(new Uint8Array());

    const rejectSpy = spyOn(
                          timeoutEngine as unknown as {
                            rejectAllPendingOperations: (reason: string) =>
                                void;
                          },
                          'rejectAllPendingOperations',
                          )
                          .and.callThrough();

    const mockWs = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    const closeSpy = spyOn(mockWs, 'close').and.callThrough();

    jasmine.clock().tick(5000);

    expect(rejectSpy).toHaveBeenCalledWith('Connection timed out');
    expect(closeSpy).toHaveBeenCalled();

    jasmine.clock().uninstall();
    MockWebSocket.shouldConnect = true;
  });
});

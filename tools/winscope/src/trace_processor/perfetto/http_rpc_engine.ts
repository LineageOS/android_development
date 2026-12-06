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

// WINSCOPE MODIFICATION START
import {getLogger, Logger} from '@compat/logging';

// WINSCOPE MODIFICATION END

import {EngineBase} from './engine';

/**
 * This implementation of Engine connects to an external trace processor
 * instance via WebSocket.
 */
export class HttpRpcEngine extends EngineBase {
  readonly mode = 'HTTP_RPC';
  readonly id: string;
  private readonly url: string;
  private requestQueue = new Array<Uint8Array>();
  private websocket?: WebSocket;
  private connected = false;
  private disposed = false;
  // WINSCOPE MODIFICATION START
  private connectionTimeoutId?: ReturnType<typeof setTimeout>;
  private readonly httpRpcLogger: Logger = getLogger('HttpRpcEngine');
  onDisconnect?: () => void;
  // WINSCOPE MODIFICATION END

  // WINSCOPE MODIFICATION START
  constructor(id: string, url: string) {
    super();
    this.id = id;
    this.url = url.replace(/^http/, 'ws').replace(/\/$/, '') + '/websocket';
  }
  // WINSCOPE MODIFICATION END

  rpcSendRequestBytes(data: Uint8Array): void {
    if (this.websocket === undefined) {
      if (this.disposed) return;
      this.httpRpcLogger.info(`Connecting to WebSocket at ${this.url}`);
      this.websocket = new WebSocket(this.url);
      this.websocket.binaryType = 'arraybuffer';

      // WINSCOPE MODIFICATION START
      this.connectionTimeoutId = setTimeout(() => {
        if (this.websocket && this.websocket.readyState !== WebSocket.OPEN) {
          this.httpRpcLogger.warn(
              `WebSocket connection to ${this.url} timed out`,
          );
          this.disposed = true;
          this.websocket.close();
          this.rejectAllPendingOperations('Connection timed out');
        }
      }, 5000);
      // WINSCOPE MODIFICATION END

      this.websocket.onopen = () => {
        // WINSCOPE MODIFICATION START
        clearTimeout(this.connectionTimeoutId);
        // WINSCOPE MODIFICATION END
        this.onWebsocketConnected();
      };
      this.websocket.onmessage = (e) => this.onWebsocketMessage(e);
      this.websocket.onclose = (e) => {
        // WINSCOPE MODIFICATION START
        clearTimeout(this.connectionTimeoutId);
        // WINSCOPE MODIFICATION END
        this.onWebsocketClosed(e);
      };
      this.websocket.onerror = (e) => {
        // WINSCOPE MODIFICATION START
        clearTimeout(this.connectionTimeoutId);
        // WINSCOPE MODIFICATION END
        this.httpRpcLogger.error('WebSocket error:', e);
        // WINSCOPE MODIFICATION START
        this.rejectAllPendingOperations(
            'Failed to connect to the local Perfetto Trace Processor service. Please ensure the Trace Processor daemon is running and listening on the expected port.');
        if (this.onDisconnect) {
          this.onDisconnect();
        }
        // WINSCOPE MODIFICATION END
      };
    }

    if (this.connected) {
      this.websocket.send(data);
    } else {
      this.requestQueue.push(data);  // onWebsocketConnected() will flush this.
    }
  }

  private onWebsocketConnected() {
    this.httpRpcLogger.info('WebSocket connected successfully');
    for (;;) {
      const queuedMsg = this.requestQueue.shift();
      if (queuedMsg === undefined) break;
      this.websocket!.send(queuedMsg);
    }
    this.connected = true;
  }

  private onWebsocketClosed(e: CloseEvent) {
    if (this.disposed) return;
    this.httpRpcLogger.info(
        `WebSocket connection closed: ${e.reason || 'No close reason'}`);
    if (e.code === 1006 && this.connected) {
      // WINSCOPE MODIFICATION START
      this.httpRpcLogger.info('Websocket closed, reconnecting');
      // WINSCOPE MODIFICATION END
      this.websocket = undefined;
      this.connected = false;
      this.rpcSendRequestBytes(new Uint8Array());
    } else {
      // WINSCOPE MODIFICATION START
      if (this.onDisconnect) {
        this.onDisconnect();
      }
      // WINSCOPE MODIFICATION END
      this.fail(`Websocket closed (${e.code}: ${e.reason}) (ERR:ws)`);
    }
  }

  private onWebsocketMessage(e: MessageEvent) {
    // WINSCOPE MODIFICATION START
    const data = e.data;
    if (data instanceof ArrayBuffer) {
      this.onRpcResponseBytes(new Uint8Array(data));
    } else {
      this.httpRpcLogger.warn(
          'Unexpected WebSocket message type: ' + typeof data);
    }
    // WINSCOPE MODIFICATION END
  }

  [Symbol.dispose]() {
    this.disposed = true;
    this.connected = false;
    const websocket = this.websocket;
    this.websocket = undefined;
    websocket?.close();
    // WINSCOPE MODIFICATION START
    clearTimeout(this.connectionTimeoutId);
    // WINSCOPE MODIFICATION END
  }
}

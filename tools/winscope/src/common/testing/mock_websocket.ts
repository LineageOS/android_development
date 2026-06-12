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

/**
 * Mock WebSocket class for testing.
 */
export class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];
  static shouldConnect = true;
  url: string;
  binaryType = 'arraybuffer';
  readyState: number = MockWebSocket.CONNECTING;
  onopen: () => void = () => {};
  onmessage: (e: MessageEvent) => void = () => {};
  onclose: (e: CloseEvent) => void = () => {};
  onerror: (e: Event) => void = () => {};

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
    if (MockWebSocket.shouldConnect) {
      setTimeout(() => {
        this.readyState = MockWebSocket.OPEN;
        this.onopen();
      }, 0);
    }
  }

  send(_data: unknown) {
    // Record send
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose({reason: 'Normal closure'} as CloseEvent);
  }
}

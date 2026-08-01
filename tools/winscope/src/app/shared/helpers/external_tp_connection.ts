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

import {Injectable, NgZone, signal, inject} from '@angular/core';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';

/**
 * Connection states for the external Trace Processor.
 */
export enum ExternalTraceConnectionState {
  DISCONNECTED,
  CONNECTING,
  CONNECTED,
  ERROR,
  RECONNECTING,
}

@Injectable({
  providedIn: 'root',
})
export class ExternalTpConnection {
  readonly connectionState = signal<ExternalTraceConnectionState>(
    ExternalTraceConnectionState.DISCONNECTED,
  );
  readonly serverUrl = signal<string | undefined>(undefined);
  readonly isLocalhost = signal<boolean>(false);
  readonly connectionError = signal<string | undefined>(undefined);

  private retryTimeoutId: ReturnType<typeof setTimeout> | undefined;
  private readonly ngZone = inject(NgZone, {optional: true});

  constructor() {}

  private runInZone(fn: () => void) {
    if (this.ngZone) {
      this.ngZone.run(fn);
    } else {
      fn();
    }
  }

  async connect(url: string, isRetry = false): Promise<void> {
    if (isRetry) {
      this.connectionState.set(ExternalTraceConnectionState.RECONNECTING);
    } else {
      this.connectionState.set(ExternalTraceConnectionState.CONNECTING);
    }
    this.serverUrl.set(url);
    this.connectionError.set(undefined);
    this.isLocalhost.set(this.isLocalhostUrl(url));

    try {
      TraceProcessorFactory.initHttpRpcEngine(url, () => {
        this.runInZone(() => {
          console.log(
            '[Winscope] ExternalTpConnection onDisconnect callback triggered',
            {
              connectionState: this.connectionState(),
              serverUrl: this.serverUrl(),
              expectedUrl: url,
            },
          );
          if (
            this.connectionState() === ExternalTraceConnectionState.CONNECTED &&
            this.serverUrl() === url
          ) {
            this.startRetryLoop(url);
          }
        });
      });
      const tp = TraceProcessorFactory.getSingleInstance();
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Connection timed out after 10 seconds'));
        }, 10000);
      });
      try {
        await Promise.race([tp.query('SELECT 1'), timeoutPromise]);
      } finally {
        clearTimeout(timeoutId);
      }
      if (
        (this.connectionState() === ExternalTraceConnectionState.CONNECTING ||
          this.connectionState() ===
            ExternalTraceConnectionState.RECONNECTING) &&
        this.serverUrl() === url
      ) {
        this.connectionState.set(ExternalTraceConnectionState.CONNECTED);
      }
    } catch (err) {
      if (
        this.connectionState() === ExternalTraceConnectionState.CONNECTING &&
        this.serverUrl() === url
      ) {
        const errorMsg = getErrorMessage(err);
        this.handleError(errorMsg);
        throw new Error(errorMsg);
      }
      if (
        this.connectionState() === ExternalTraceConnectionState.RECONNECTING &&
        this.serverUrl() === url
      ) {
        throw err;
      }
    }
  }

  private startRetryLoop(url: string) {
    this.connectionState.set(ExternalTraceConnectionState.RECONNECTING);
    this.connectionError.set(undefined);

    const attemptRetry = async () => {
      if (
        this.connectionState() !== ExternalTraceConnectionState.RECONNECTING ||
        this.serverUrl() !== url
      ) {
        return;
      }

      try {
        await this.connect(url, true);
      } catch {
        if (
          this.connectionState() ===
            ExternalTraceConnectionState.RECONNECTING &&
          this.serverUrl() === url
        ) {
          this.retryTimeoutId = setTimeout(() => {
            this.runInZone(() => {
              void attemptRetry();
            });
          }, 3000);
        }
      }
    };

    this.retryTimeoutId = setTimeout(() => {
      this.runInZone(() => {
        void attemptRetry();
      });
    }, 3000);
  }

  disconnect() {
    clearTimeout(this.retryTimeoutId);
    TraceProcessorFactory.reset();
    this.connectionState.set(ExternalTraceConnectionState.DISCONNECTED);
    this.serverUrl.set(undefined);
    this.isLocalhost.set(false);
    this.connectionError.set(undefined);
  }

  private handleError(error: string) {
    this.connectionState.set(ExternalTraceConnectionState.ERROR);
    this.connectionError.set(error);
  }

  isLocalhostUrl(urlStr: string): boolean {
    try {
      // Handle cases without protocol like localhost:9001
      const hasProtocol =
        urlStr.startsWith('http://') ||
        urlStr.startsWith('https://') ||
        urlStr.startsWith('ws://') ||
        urlStr.startsWith('wss://');
      const formattedUrl = hasProtocol ? urlStr : `http://${urlStr}`;
      const url = new URL(formattedUrl);
      const hostname = url.hostname;
      return (
        hostname === 'localhost' ||
        hostname === '127.0.0.1' ||
        hostname === '[::1]'
      );
    } catch {
      return false;
    }
  }
}

const getErrorMessage = (err: unknown): string => {
  if (err === null || err === undefined) return 'Unknown error';
  if (err instanceof Error) return err.message;
  if (typeof err === 'object') {
    try {
      const errObj = err as Record<string, unknown>;
      const message = errObj['message'] || errObj['statusText'];
      if (message) {
        return String(message);
      }
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err);
};

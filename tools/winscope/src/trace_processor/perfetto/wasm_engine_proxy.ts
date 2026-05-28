// Copyright (C) 2018 The Android Open Source Project
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import {getLogger} from '@compat/logging';
import {traceProcessorWasmUrl} from '@compat/wasm_modules';

import {EngineBase} from './engine';
import {assertExists, assertTrue} from './logging';

const logger = getLogger('WasmEngineProxy');

let bundlePath: string;
let idleWasmWorker: Worker;
// Compiled once on the main thread and shared with every worker we spawn so
// V8 reuses the same tiered-up wasm code across workers. Lazy because
// unit-test setups transitively import this file but never start a wasm
// worker — fetching the .wasm at module-load would error there.
let precompiledWasmModule: Promise<WebAssembly.Module> | undefined;
let wasmInitialized = false;

export function initWasm(root: string) {
  if (wasmInitialized) return;
  wasmInitialized = true;

  if (precompiledWasmModule === undefined) {
    const wasmUrl = root + traceProcessorWasmUrl();
    precompiledWasmModule = WebAssembly.compileStreaming(fetch(wasmUrl))
      .catch((err) => {
        logger.error('compileStreaming failed, falling back to manual arrayBuffer compilation', err);
        return fetch(wasmUrl)
          .then((response) => {
            if (!response.ok) {
              throw new Error(`Network fetch failed for WASM binary (status: ${response.status})`);
            }
            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('text/html')) {
              throw new Error('Failed to fetch WASM binary: received HTML response instead of WASM file');
            }
            return response.arrayBuffer();
          })
          .then((buffer) => {
            try {
              return WebAssembly.compile(buffer);
            } catch (compileErr) {
              const message = compileErr instanceof Error ? compileErr.message : String(compileErr);
              throw new Error(`WASM compilation failed: ${message}`);
            }
          });
      });
  }
  bundlePath = root + 'engine_bundle.js';
  idleWasmWorker = new Worker(bundlePath);
}

/**
 * This implementation of Engine uses a WASM backend hosted in a separate
 * worker thread. The entrypoint of the worker thread is engine/index.ts.
 */
export class WasmEngineProxy extends EngineBase {
  readonly id: string;
  private port: MessagePort;
  private worker: Worker;

  constructor(id: string) {
    super();
    this.id = id;
    const channel = new MessageChannel();
    const port1 = channel.port1;
    this.port = channel.port2;

    // We keep an idle instance around to hide the latency of initializing the
    // instance. Creating the worker (new Worker()) is ~instantaneous, but then
    // the initialization in the worker thread (i.e. the call to
    // `new WasmBridge()` that engine/index.ts makes) takes several seconds.
    // Here we hide that initialization latency by always keeping an idle worker
    // around. The latency is hidden by the fact that the user usually takes few
    // seconds until they click on "open trace file" and pick a file.
    this.worker = assertExists(idleWasmWorker);
    idleWasmWorker = new Worker(bundlePath);

    const worker = this.worker;
    assertExists(precompiledWasmModule)
      .then((wasmModule) => {
        worker.postMessage({port: port1, wasmModule}, [port1]);
      })
      .catch((err) => {
        logger.error('Failed to initialize WASM module:', err);
        this.rejectAllPendingOperations(`Wasm initialization failed: ${err.message}`);
      });
    this.port.onmessage = this.onMessage.bind(this);
  }

  onMessage(m: MessageEvent) {
    assertTrue(m.data instanceof Uint8Array);
    super.onRpcResponseBytes(m.data as Uint8Array);
  }

  rpcSendRequestBytes(data: Uint8Array): void {
    // We deliberately don't use a transfer list because protobufjs reuses the
    // same buffer when encoding messages (which is good, because creating a new
    // TypedArray for each decode operation would be too expensive).
    this.port.postMessage(data);
  }
}

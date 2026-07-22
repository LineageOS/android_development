/*
 * Copyright (C) 2024 The Android Open Source Project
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

import {getRootUrl} from '@common/window';
import {globalConfig} from '@compat/global_config';
import {HttpRpcEngine} from '@trace_processor/perfetto/http_rpc_engine';
import {
  initWasm,
  WasmEngineProxy,
} from '@trace_processor/perfetto/wasm_engine_proxy';

import {TraceProcessor, TraceProcessorProxy} from './trace_processor';

export class TraceProcessorFactory {
  private static tp?: TraceProcessor;

  static getSingleInstance(): TraceProcessor {
    if (!TraceProcessorFactory.tp) {
      const traceProcessorRootUrl = globalConfig.isTestMode()
        ? location.origin + '/'
        : getRootUrl();
      initWasm(traceProcessorRootUrl);
      const engineId = 'random-id';
      TraceProcessorFactory.tp = new TraceProcessorProxy(
        new WasmEngineProxy(engineId),
      );
    }
    return TraceProcessorFactory.tp;
  }

  static initHttpRpcEngine(url: string, onDisconnect?: () => void) {
    const engineId = 'http-rpc-engine';
    const engine = new HttpRpcEngine(engineId, url);
    if (onDisconnect) {
      engine.onDisconnect = onDisconnect;
    }
    TraceProcessorFactory.tp = new TraceProcessorProxy(engine);
  }

  static reset() {
    TraceProcessorFactory.tp = undefined;
  }

  static isInitialized(): boolean {
    return TraceProcessorFactory.tp !== undefined;
  }
}

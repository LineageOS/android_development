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

import {
  traceProcessorWasmUrl,
  traceProcessorWasmUrl64,
} from '@compat/wasm_modules';
import {getWasmEngineWorkerResourceUrl} from '@compat/workers';
import {configureTraceProcessor} from '@trace_processor/config';

/**
 * Configures the shared trace_processor engine for tests. Uses winscope's real
 * wasm asset URLs so the engine actually loads, but omits the app-level
 * auth/analytics hooks. This lets tests below the app layer exercise the real
 * engine without depending on the winscope adapter (and its @services deps).
 */
export function configureTraceProcessorForTest() {
  configureTraceProcessor({
    wasmUrl: traceProcessorWasmUrl(),
    wasmUrl64: traceProcessorWasmUrl64(),
    workerBundleUrl: getWasmEngineWorkerResourceUrl(),
  });
}

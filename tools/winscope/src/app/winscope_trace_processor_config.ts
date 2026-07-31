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

import {analyticsLogEvent} from '@common/analytics';
import {makeWarningGlobalAuthTimeout} from '@compat/env/warnings';
import {isLoggedOut} from '@compat/global_auth_checker';
import {
  traceProcessorWasmUrl,
  traceProcessorWasmUrl64,
} from '@compat/wasm_modules';
import {getWasmEngineWorkerResourceUrl} from '@compat/workers';
import {UserNotifier} from '@services/user_notifier';
import {configureTraceProcessor} from '@trace_processor/config';

async function handleGlobalAuthTimeout() {
  if (await isLoggedOut()) {
    UserNotifier.add(makeWarningGlobalAuthTimeout()).notify();
  }
}

/**
 * Configures the (otherwise app-neutral) shared trace_processor web engine with
 * winscope's asset URLs and auth/analytics hooks. This preserves the engine's
 * original behavior now that those concerns have been factored out of the
 * engine itself. Must be called once before the engine is used.
 */
export function configureWinscopeTraceProcessor() {
  configureTraceProcessor({
    wasmUrl: traceProcessorWasmUrl(),
    wasmUrl64: traceProcessorWasmUrl64(),
    workerBundleUrl: getWasmEngineWorkerResourceUrl(),
    onLoaded: () => {
      handleGlobalAuthTimeout();
    },
    onError: () => {
      handleGlobalAuthTimeout();
    },
    onQueryFinished: (durationMs) => {
      analyticsLogEvent('tp_general_query_time', {value: durationMs});
    },
  });
}

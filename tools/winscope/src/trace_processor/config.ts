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

import {TrustedResourceUrl} from 'safevalues';

/**
 * Runtime configuration for the shared Perfetto trace_processor web engine.
 *
 * The engine is intentionally framework-agnostic: instead of hard-coding
 * winscope-specific asset URLs and auth/analytics hooks, the embedding
 * application supplies them here. URLs are `TrustedResourceUrl`s so the
 * caller (which knows the literal serving paths) constructs them with
 * safevalues; the engine only consumes them.
 */
export interface TraceProcessorWebConfig {
  /** URL of the 32-bit `trace_processor.wasm` binary. */
  wasmUrl: string;
  /**
   * URL of the 64-bit `trace_processor_memory64.wasm` binary. When provided and
   * the browser supports the wasm memory64 proposal, the engine loads this in
   * place of `wasmUrl` (required for traces larger than 4GiB). The worker
   * (`engine_bundle.js`) picks its factory with the same check, so both wasm
   * variants must be built from the same source as the worker. Optional: omit
   * to always use `wasmUrl`.
   */
  wasmUrl64?: string;
  /** URL of the `engine_bundle.js` worker script. */
  workerBundleUrl: string;
  /** Optional hook invoked once the wasm binary has been fetched. */
  onLoaded?: () => void;
  /** Optional hook invoked when the wasm worker reports an error. */
  onError?: () => void;
  /** Optional hook invoked with the duration (ms) of each finished `query()`. */
  onQueryFinished?: (durationMs: number) => void;
}

let config: TraceProcessorWebConfig | undefined;

/** Sets the global configuration. Must be called before the engine is used. */
export function configureTraceProcessor(c: TraceProcessorWebConfig): void {
  config = c;
}

/** Returns the global configuration, throwing if it has not been set. */
export function getTraceProcessorConfig(): TraceProcessorWebConfig {
  if (config === undefined) {
    throw new Error(
      'Perfetto trace_processor web engine is not configured. ' +
        'Call configureTraceProcessor() before using the engine.',
    );
  }
  return config;
}

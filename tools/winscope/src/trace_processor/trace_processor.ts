/*
 * Copyright (C) 2025 The Android Open Source Project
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
import {EngineBase, TraceProcessorConfig,} from '@trace_processor/perfetto/engine';

import {QueryResult} from './query_result';
import {RawDataQueryResult} from './raw_data_query_result';

/**
 * Interface for a trace processor, defining methods to query, reset, parse,
 * and notify end-of-file for trace data.
 */
export interface TraceProcessor {
  query(sqlQuery: string): Promise<QueryResult>;
  rawQuery(sqlQuery: string): Promise<RawDataQueryResult>;
  reset(config: TraceProcessorConfig): Promise<void>;
  parse(data: Uint8Array): Promise<void>;
  notifyEof(): Promise<void>;
  isExternal(): boolean;
}

/**
 * A `TraceProcessor` implementation that proxies calls to a WebAssembly-based
 * trace processing engine (`WasmEngineProxy`). This class is responsible for
 * interacting with the WASM module to perform trace queries and parsing.
 * It also logs analytics for query performance.
 */
export class TraceProcessorProxy implements TraceProcessor {
  private readonly engine: EngineBase;

  constructor(engine: EngineBase) {
    this.engine = engine;
  }

  isExternal(): boolean {
    return this.engine.id === 'http-rpc-engine';
  }

  async query(sqlQuery: string): Promise<QueryResult> {
    const startTimeMs = Date.now();
    const result = await this.engine.query(sqlQuery);
    analyticsLogEvent('tp_general_query_time', {
      value: Date.now() - startTimeMs,
    });
    return result;
  }

  async rawQuery(sqlQuery: string): Promise<RawDataQueryResult> {
    const result = new RawDataQueryResult();
    this.engine.streamingQuery(result, sqlQuery);
    const resolvedResult = await result.waitAllBatches();
    return resolvedResult;
  }

  async reset(config: TraceProcessorConfig) {
    await this.engine.resetTraceProcessor(config);
  }

  async parse(data: Uint8Array) {
    await this.engine.parse(data);
  }

  async notifyEof() {
    await this.engine.notifyEof();
  }
}

/**
 * Helper to check if a database relation (table/view/virtual table) is already
 * initialized in the given TraceProcessor instance.
 */
export async function isInitialized(
    traceProcessor: TraceProcessor,
    name: string,
    ): Promise<boolean> {
  const checkTable = await traceProcessor.query(
      `SELECT name FROM sqlite_master WHERE name='${name}'`,
  );
  return checkTable.numRows() > 0;
}

/**
 * Conditionally runs a setup SQL query on the TraceProcessor only if the target
 * table or view has not yet been initialized.
 */
export async function initializeTableOrViewIfNotExists(
    traceProcessor: TraceProcessor,
    name: string,
    sql: string,
    ): Promise<void> {
  if (!(await isInitialized(traceProcessor, name))) {
    await traceProcessor.query(sql);
  }
}

/**
 * Conditionally creates a table on the TraceProcessor only if it does not yet
 * exist.
 */
export async function initializeTableIfNotExists(
    traceProcessor: TraceProcessor,
    tableName: string,
    sql: string,
    ): Promise<void> {
  await initializeTableOrViewIfNotExists(traceProcessor, tableName, sql);
}

/**
 * Conditionally creates a view on the TraceProcessor only if it does not yet
 * exist.
 */
export async function initializeViewIfNotExists(
    traceProcessor: TraceProcessor,
    viewName: string,
    sql: string,
    ): Promise<void> {
  await initializeTableOrViewIfNotExists(traceProcessor, viewName, sql);
}

/*
 * Copyright (C) 2023 The Android Open Source Project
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

import {ParserTimestampConverter} from '@common/time/timestamp_converter';
import {getLogger, Logger} from '@compat/logging';
import {Analytics} from '@logging/analytics';
import {buildTraceGeometryData, TraceGeometryData,} from '@parsers/helpers/trace_geometry_data';
import {makeWarningInvalidPerfettoTrace} from '@parsers/helpers/warnings';
import {AbstractParser} from '@parsers/perfetto/abstract_parser';
import {UserNotifier} from '@services/user_notifier';
import {TraceFile} from '@trace_api/trace_file';
import {TraceProcessor} from '@trace_processor/trace_processor';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {Subject} from 'rxjs';

export interface ProcessedFile {
  parsers: Array<AbstractParser<HierarchyTreeNode>>;
  isPerfettoTrace: boolean;
  traceGeometryData: TraceGeometryData;
}

export interface PerfettoParserClass {
  createInstance(
    traceFile: TraceFile,
    traceProcessor: TraceProcessor,
    timestampConverter: ParserTimestampConverter,
    traceGeometryData: TraceGeometryData,
  ): Promise<Array<AbstractParser<HierarchyTreeNode>>>;
}

export class PerfettoParserFactory {
  private static readonly CHUNK_SIZE_BYTES = 50 * 1024 * 1024;
  private static readonly NO_ENTRIES_ERROR_REGEX =
    /Perfetto trace has no \w+(\w|\s)* entries/;
  private readonly parsers: PerfettoParserClass[] = [];

  constructor(private readonly logger: Logger = getLogger('ParserFactory')) {}

  addParser(parser: PerfettoParserClass): PerfettoParserFactory {
    this.parsers.push(parser);
    return this;
  }

  /**
   * Creates and initializes parser instances for all available trace types in an
   * already existing TraceProcessor session.
   *
   * Unlike {@link processFile}, this method is designed for scenarios where trace data
   * is already loaded in the TraceProcessor (e.g., hot-reloading or incremental parsing).
   * It queries the TraceProcessor session directly by instantiating each parser and checking
   * if they throw a "no entries" or similar error, or if they succeed.
   *
   * @param traceProcessor The active TraceProcessor instance.
   * @param timestampConverter Converter for parsing timestamps.
   * @return A list of fully-initialized parser instances and the trace geometry data.
   */
  async createParsersForAvailableTraces(
    traceProcessor: TraceProcessor,
    timestampConverter: ParserTimestampConverter,
  ): Promise<{
    parsers: Array<AbstractParser<HierarchyTreeNode>>;
    traceGeometryData: TraceGeometryData;
  }> {
    this.logger.info(`[Trace Discovery] Starting trace parser creation...`);

    await this.processGeometryTables(traceProcessor);
    const traceGeometryData = await buildTraceGeometryData(traceProcessor);

    const dummyFile = new File([], 'external_trace_processor');
    const traceFile = new TraceFile(dummyFile);

    const parsers = await this.createParsers(
      traceFile,
      traceProcessor,
      timestampConverter,
      traceGeometryData,
    );

    return {parsers, traceGeometryData};
  }

  async processFile(
    traceFile: TraceFile,
    timestampConverter: ParserTimestampConverter,
    progressSubject?: Subject<ProgressUpdate>,
  ): Promise<ProcessedFile> {
    const traceProcessor = await this.initializeTraceProcessor();
    try {
      await this.loadFileInTp(traceFile.file, traceProcessor, progressSubject);
      await traceProcessor.notifyEof();
    } catch (e) {
      this.logger.error('Trace processor failed to parse data:', e);
      return {
        parsers: [],
        isPerfettoTrace: false,
        traceGeometryData: new TraceGeometryData(),
      };
    }

    progressSubject?.next({
      message: 'Reading from trace processor...',
    });

    await this.processGeometryTables(traceProcessor);
    const traceGeometryData = await buildTraceGeometryData(traceProcessor);

    const parsers = await this.createParsers(
      traceFile,
      traceProcessor,
      timestampConverter,
      traceGeometryData,
    );

    return {parsers, isPerfettoTrace: true, traceGeometryData};
  }

  private async createParsers(
    traceFile: TraceFile,
    traceProcessor: TraceProcessor,
    timestampConverter: ParserTimestampConverter,
    traceGeometryData: TraceGeometryData,
  ): Promise<Array<AbstractParser<HierarchyTreeNode>>> {
    const parsers: Array<AbstractParser<HierarchyTreeNode>> = [];
    const errors: string[] = [];

    for (const parserClass of this.parsers) {
      try {
        const parserInstances = await parserClass.createInstance(
          traceFile,
          traceProcessor,
          timestampConverter,
          traceGeometryData,
        );
        for (const parserInstance of parserInstances) {
          await parserInstance.parse();
          parsers.push(parserInstance);
        }
      } catch (e) {
        const error = e as Error;
        // If TP contains no entries for a particular trace type, the resulting
        // error message matches ParserFactory.NO_ENTRIES_ERROR_REGEX. These
        // messages are discarded, and if no parser is found, one representative
        // message is reported to the user below.
        if (PerfettoParserFactory.NO_ENTRIES_ERROR_REGEX.test(error.message)) {
          continue;
        }
        this.logger.error(
          `Failed to parse Perfetto trace type using constructor ${(parserClass as unknown as {name: string}).name}:`,
          error,
        );
        errors.push(error.message);
      }
    }

    const hasFoundParser = parsers.length > 0;
    if (!hasFoundParser && errors.length === 0) {
      errors.push('Perfetto trace has no Winscope trace entries');
    }

    if (errors.length > 0) {
      UserNotifier.add(
        makeWarningInvalidPerfettoTrace(traceFile.getDescriptor(), errors),
      );
    }

    return parsers;
  }

  private async initializeTraceProcessor(): Promise<TraceProcessor> {
    const traceProcessor = TraceProcessorFactory.getSingleInstance();

    await traceProcessor.reset({
      cropTrackEvents: false,
      ingestFtraceInRawTable: false,
      analyzeTraceProtoContent: false,
      ftraceDropUntilAllCpusValid: false,
    });
    Analytics.Memory.logUsage('tp_initialized');

    return traceProcessor;
  }

  private async processGeometryTables(traceProcessor: TraceProcessor) {
    await traceProcessor.query('INCLUDE PERFETTO MODULE android.winscope.rect');
    // External HttpRpcEngine TraceProcessor sessions persist between loads, so we must check if the table already exists before creating it
    const checkTable = await traceProcessor.query(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='winscope_rect'",
    );
    if (checkTable.numRows() === 0) {
      await traceProcessor.query(`CREATE PERFETTO TABLE winscope_rect AS
        SELECT
          tr.id as trace_rect_id,
          tr.group_id,
          tr.depth,
          tr.is_spy,
          tr.is_visible,
          tr.opacity,
          tr.transform_id,
          rr.x,
          rr.y,
          rr.w,
          rr.h
        FROM android_winscope_trace_rect AS tr
        INNER JOIN android_winscope_rect AS rr
          ON tr.rect_id = rr.id`);
    }
  }

  private async loadFileInTp(
    file: File,
    traceProcessor: TraceProcessor,
    progressSubject?: Subject<ProgressUpdate>,
  ) {
    for (
      let chunkStart = 0;
      chunkStart < file.size;
      chunkStart += PerfettoParserFactory.CHUNK_SIZE_BYTES
    ) {
      progressSubject?.next({
        message: 'Loading perfetto trace...',
        percentage: (chunkStart / file.size) * 100,
      });
      const chunkEnd = chunkStart + PerfettoParserFactory.CHUNK_SIZE_BYTES;
      const data = await file.slice(chunkStart, chunkEnd).arrayBuffer();
      await traceProcessor.parse(new Uint8Array(data));
    }
  }
}

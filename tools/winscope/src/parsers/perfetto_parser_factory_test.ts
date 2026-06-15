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

import {getFixtureFile} from '@common/testing/io_helpers';
import {makeConverterNoRteOffsets} from '@common/time/testing/test_helpers';
import {ParserTimestampConverter} from '@common/time/timestamp_converter';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {ParserCujs} from '@parsers/cujs/perfetto/parser_cujs';
import {TraceGeometryData} from '@parsers/helpers/trace_geometry_data';
import {makeWarningInvalidPerfettoTrace} from '@parsers/helpers/warnings';
import {ParserKeyEvent} from '@parsers/input/parser_key_event';
import {ParserMotionEvent} from '@parsers/input/parser_motion_event';
import {ParserInputMethodClients} from '@parsers/input_method/parser_input_method_clients';
import {ParserInputMethodManagerService} from '@parsers/input_method/parser_input_method_manager_service';
import {ParserInputMethodService} from '@parsers/input_method/parser_input_method_service';
import {AbstractParser} from '@parsers/perfetto/abstract_parser';
import {ParserConstructor} from '@parsers/perfetto/parser_constructor';
import {ParserProtolog} from '@parsers/protolog/parser_protolog';
import {ParserSurfaceFlinger} from '@parsers/surface_flinger/parser_surface_flinger';
import {ParserTransactions} from '@parsers/transactions/parser_transactions';
import {ParserTransitions} from '@parsers/transitions/parser_transitions';
import {ParserViewCapture} from '@parsers/view_capture/parser_view_capture';
import {ParserWindowManager} from '@parsers/window_manager/parser_window_manager';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {TraceFile} from '@trace_api/trace_file';
import {TraceType} from '@trace_api/trace_type';
import {QueryResult, RowIterator} from '@trace_processor/query_result';
import {TraceProcessor} from '@trace_processor/trace_processor';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';

import {PerfettoParserFactory,} from './perfetto_parser_factory';

describe('PerfettoParserFactory', () => {
  const emptyGeometryData = new TraceGeometryData();
  let mockTp: jasmine.SpyObj<TraceProcessor>;
  let mockFile: TraceFile;

  beforeAll(async () => {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
  });

  beforeEach(() => {
    mockTp = jasmine.createSpyObj<TraceProcessor>('TraceProcessor', [
      'query',
      'reset',
      'parse',
      'notifyEof',
    ]);
    mockTp.reset.and.returnValue(Promise.resolve());
    mockTp.parse.and.returnValue(Promise.resolve());
    mockTp.notifyEof.and.returnValue(Promise.resolve());

    const mockIter = jasmine.createSpyObj<RowIterator>('RowIterator', [
      'valid',
      'next',
      'get',
    ]);
    mockIter.valid.and.returnValue(false);

    const mockResult = jasmine.createSpyObj<QueryResult>('QueryResult', [
      'numRows',
      'iter',
      'firstRow',
    ]);
    mockResult.numRows.and.returnValue(0);
    mockResult.iter.and.returnValue(mockIter);

    mockTp.query.and.returnValue(Promise.resolve(mockResult));

    spyOn(TraceProcessorFactory, 'getSingleInstance').and.returnValue(mockTp);

    const blob = new Blob([new Uint8Array([1, 2, 3])], {
      type: 'application/octet-stream',
    });
    mockFile = new TraceFile(new File([blob], 'test.perfetto-trace'));
  });

  describe('createParsersForAvailableTraces', () => {
    it('creates and returns parsers for available traces', async () => {
      const mockParser1 = createMockParserConstructor(
          TraceType.SURFACE_FLINGER,
          true,
      );
      const mockParser2 = createMockParserConstructor(
          TraceType.WINDOW_MANAGER,
          false,
      );

      const factory = new PerfettoParserFactory()
                          .addParser(mockParser1)
                          .addParser(mockParser2);

      const {parsers, traceGeometryData} =
          await factory.createParsersForAvailableTraces(
              mockTp,
              makeConverterNoRteOffsets(),
          );

      expect(parsers.length).toBe(1);
      expect(parsers[0].getTraceType()).toEqual(TraceType.SURFACE_FLINGER);
      expect(traceGeometryData).toBeDefined();
    });

    it('gracefully handles failures in parser instantiation', async () => {
      const failingConstructor = async () => {
        throw new Error('Creation failed');
      };

      const workingConstructor = createMockParserConstructor(
          TraceType.WINDOW_MANAGER,
          true,
      );

      const factory = new PerfettoParserFactory()
                          .addParser(failingConstructor)
                          .addParser(workingConstructor);

      const {parsers} = await factory.createParsersForAvailableTraces(
          mockTp,
          makeConverterNoRteOffsets(),
      );

      expect(parsers.length).toBe(1);
      expect(parsers[0].getTraceType()).toEqual(TraceType.WINDOW_MANAGER);
    });
  });

  describe('processFile', () => {
    it('successfully processes file and returns created parsers', async () => {
      const mockParser1 =
          createMockParserConstructor(TraceType.SURFACE_FLINGER);
      const mockParser2 = createMockParserConstructor(TraceType.WINDOW_MANAGER);

      const factory = new PerfettoParserFactory()
                          .addParser(mockParser1)
                          .addParser(mockParser2);

      const processed = await factory.processFile(
          mockFile,
          makeConverterNoRteOffsets(),
      );
      expect(processed.parsers.length).toBe(2);
      expect(processed.parsers[0].getTraceType())
          .toEqual(
              TraceType.SURFACE_FLINGER,
          );
      expect(processed.parsers[1].getTraceType())
          .toEqual(
              TraceType.WINDOW_MANAGER,
          );
      expect(processed.isPerfettoTrace).toBeTrue();
    });

    it('is robust to non-perfetto files (TraceProcessor fails to parse)',
       async () => {
         mockTp.parse.and.rejectWith(new Error('Failed to parse trace'));

         const mockParser =
             createMockParserConstructor(TraceType.SURFACE_FLINGER);
         const factory = new PerfettoParserFactory().addParser(mockParser);

         const processed = await factory.processFile(
             mockFile,
             makeConverterNoRteOffsets(),
         );
         expect(processed.parsers.length).toBe(0);
         expect(processed.isPerfettoTrace).toBeFalse();
         expect(processed.traceGeometryData).toEqual(emptyGeometryData);
       });

    it('is robust to files containing no winscope entries', async () => {
      const mockParser = createMockParserConstructor(
          TraceType.SURFACE_FLINGER,
          false,
      );
      const factory = new PerfettoParserFactory().addParser(mockParser);

      const userNotifierChecker = new UserNotifierChecker();
      const processed = await factory.processFile(
          mockFile,
          makeConverterNoRteOffsets(),
      );

      expect(processed.parsers.length).toBe(0);
      expect(processed.isPerfettoTrace).toBeTrue();
      userNotifierChecker.expectAdded([
        makeWarningInvalidPerfettoTrace(
            mockFile.getDescriptor(),
            [
              'Perfetto trace has no Winscope trace entries',
            ]),
      ]);
    });

    it('gracefully records warnings for unexpected initialization errors',
       async () => {
         const mockConstructor = async (
             _traceFile: TraceFile,
             _traceProcessor: TraceProcessor,
             _timestampConverter: ParserTimestampConverter,
             _traceGeometryData: TraceGeometryData,
             ) => {
           throw new Error('Unexpected crash in constructor');
         };

         const factory = new PerfettoParserFactory().addParser(mockConstructor);

         const userNotifierChecker = new UserNotifierChecker();
         const processed = await factory.processFile(
             mockFile,
             makeConverterNoRteOffsets(),
         );

         expect(processed.parsers.length).toBe(0);
         expect(processed.isPerfettoTrace).toBeTrue();
         userNotifierChecker.expectAdded([
           makeWarningInvalidPerfettoTrace(
               mockFile.getDescriptor(),
               [
                 'Unexpected crash in constructor',
               ]),
         ]);
       });
  });

  describe('processFile (integration)', () => {
    beforeEach(() => {
      (TraceProcessorFactory.getSingleInstance as jasmine.Spy)
          .and.callThrough();
    });

    it('is robust to invalid perfetto file', async () => {
      const userNotifierChecker = new UserNotifierChecker();
      await checkRobustToFile('invalid_files/invalid_protolog.perfetto-trace');
      userNotifierChecker.expectAdded([
        makeWarningInvalidPerfettoTrace(
            'invalid_protolog.perfetto-trace',
            [
              'Perfetto trace has no Winscope trace entries',
            ]),
      ]);
    });

    it('is robust to non-perfetto file', async () => {
      await checkRobustToFile(
          'traces/elapsed_timestamp/SurfaceFlinger.pb',
          false,
      );
    });

    it('is robust to empty perfetto file', async () => {
      await checkRobustToFile(
          'invalid_files/no_winscope_traces.perfetto-trace',
      );
    });

    async function checkRobustToFile(filepath: string, isPerfettoTrace = true) {
      const file = new TraceFile(await getFixtureFile(filepath));
      const processed = await createPerfettoParserFactory().processFile(
          file,
          makeConverterNoRteOffsets(),
      );
      expect(processed.parsers.length).toBe(0);
      expect(processed.isPerfettoTrace).toEqual(isPerfettoTrace);
      expect(processed.traceGeometryData).toEqual(emptyGeometryData);
    }

    it('creates IME readers', async () => {
      await createsReaderForFile('traces/perfetto/ime.perfetto-trace', [
        TraceType.INPUT_METHOD_CLIENTS,
        TraceType.INPUT_METHOD_MANAGER_SERVICE,
        TraceType.INPUT_METHOD_SERVICE,
      ]);
    });

    it('creates ProtoLog reader', async () => {
      await createsReaderForFile('traces/perfetto/protolog.perfetto-trace', [
        TraceType.PROTO_LOG,
      ]);
    });

    it('creates SurfaceFlinger reader', async () => {
      await createsReaderForFile(
          'traces/perfetto/layers_trace.perfetto-trace',
          [TraceType.SURFACE_FLINGER],
          true,
      );
    });

    it('creates Transactions reader', async () => {
      await createsReaderForFile(
          'traces/perfetto/transactions_trace.perfetto-trace',
          [TraceType.TRANSACTIONS],
      );
    });

    it('creates Transitions reader', async () => {
      await createsReaderForFile(
          'traces/perfetto/shell_transitions_trace.perfetto-trace',
          [TraceType.TRANSITION],
      );
    });

    it('creates ViewCapture reader', async () => {
      await createsReaderForFile(
          'traces/perfetto/viewcapture.perfetto-trace',
          [TraceType.VIEW_CAPTURE],
          true,
      );
    });

    it('creates WindowManager reader', async () => {
      await createsReaderForFile(
          'traces/perfetto/windowmanager.perfetto-trace',
          [TraceType.WINDOW_MANAGER],
          true,
      );
    });

    it('creates Input readers', async () => {
      await createsReaderForFile(
          'traces/perfetto/input-events.perfetto-trace',
          [TraceType.INPUT_MOTION_EVENT, TraceType.INPUT_KEY_EVENT],
      );
    });

    it('creates CUJ reader', async () => {
      await createsReaderForFile('traces/perfetto/cujs.perfetto-trace', [
        TraceType.CUJS,
      ]);
    });

    it('is robust to non-perfetto file (screenshot)', async () => {
      const file = await getFixtureFile('traces/screenshot/screenshot.png');
      const processedFiles = await createPerfettoParserFactory().processFile(
          new TraceFile(file),
          makeConverterNoRteOffsets(),
          undefined,
      );
      expect(processedFiles.parsers.length).toBe(0);
    });

    async function createsReaderForFile(
        filepath: string,
        types: TraceType[],
        hasGeometryData = false,
    ) {
      const file = new TraceFile(await getFixtureFile(filepath));
      await processFiles(file, types, hasGeometryData);
    }

    async function processFiles(
        file: TraceFile,
        types: TraceType[],
        hasGeometryData: boolean,
    ) {
      const processedFiles = await createPerfettoParserFactory().processFile(
          file,
          makeConverterNoRteOffsets(),
      );
      expect(
          processedFiles.parsers.map((p) => p.getTraceType()).sort(),
          )
          .toEqual(types.sort());
      expect(processedFiles.isPerfettoTrace).toEqual(true);
      if (hasGeometryData) {
        expect(processedFiles.traceGeometryData).not.toEqual(emptyGeometryData);
      } else {
        expect(processedFiles.traceGeometryData).toEqual(emptyGeometryData);
      }
    }
  });

  function createMockParserConstructor(
      traceType: TraceType,
      shouldSucceed = true,
      ): ParserConstructor {
    const mockInstance =
        jasmine.createSpyObj<AbstractParser<HierarchyTreeNode>>(
            'ParserInstance', ['parse', 'getTraceType']);
    mockInstance.getTraceType.and.returnValue(traceType);
    mockInstance.parse.and.returnValue(Promise.resolve());

    const constructorFunction = async (
        _traceFile: TraceFile,
        _traceProcessor: TraceProcessor,
        _timestampConverter: ParserTimestampConverter,
        _traceGeometryData: TraceGeometryData,
        ) => {
      if (shouldSucceed) {
        return [mockInstance];
      }
      throw new Error('Perfetto trace has no SF entries');
    };
    return constructorFunction;
  }

  function createPerfettoParserFactory(): PerfettoParserFactory {
    return new PerfettoParserFactory()
        .addParser(ParserInputMethodClients.createInstance)
        .addParser(ParserInputMethodManagerService.createInstance)
        .addParser(ParserInputMethodService.createInstance)
        .addParser(ParserProtolog.createInstance)
        .addParser(ParserSurfaceFlinger.createInstance)
        .addParser(ParserTransactions.createInstance)
        .addParser(ParserTransitions.createInstance)
        .addParser(ParserViewCapture.createInstance)
        .addParser(ParserWindowManager.createInstance)
        .addParser(ParserMotionEvent.createInstance)
        .addParser(ParserKeyEvent.createInstance)
        .addParser(ParserCujs.createInstance);
  }
});

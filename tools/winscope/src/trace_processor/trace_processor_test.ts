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

import {getFixtureFile} from '@common/testing/io_helpers';
import {EngineBase} from '@trace_processor/perfetto/engine';
import {initWasm, WasmEngineProxy,} from '@trace_processor/perfetto/wasm_engine_proxy';

import {initializeTableIfNotExists, initializeTableOrViewIfNotExists, initializeViewIfNotExists, isInitialized, TraceProcessor, TraceProcessorProxy,} from './trace_processor';

describe('TraceProcessorProxy', () => {
  beforeAll(() => {
    initWasm(
        location.origin + '/base/deps_build/trace_processor/to_be_served/',
    );
  });

  it('can parse and query a trace', async () => {
    const processor = new TraceProcessorProxy(
        new WasmEngineProxy('test_engine'),
    );

    // Load a test fixture
    const file = await getFixtureFile(
        'traces/perfetto/layers_trace.perfetto-trace',
    );
    const buffer = await file.arrayBuffer();
    const data = new Uint8Array(buffer);

    // Parse the trace
    await processor.parse(data);
    await processor.notifyEof();

    // Query the trace
    const result = await processor.query(
        'SELECT count(*) as count FROM surfaceflinger_layers_snapshot',
    );
    expect(result.numRows()).toBe(1);
    const row = result.firstRow({count: 0n});
    expect(Number(row.count)).toBeGreaterThan(0);
  });

  it('rejects all pending operations and clears queues on engine failure',
     async () => {
       class FakeEngine extends EngineBase {
         readonly id = 'fake_engine';
         rpcSendRequestBytes(_data: Uint8Array): void {}
       }

       const engine = new FakeEngine();
       const processor = new TraceProcessorProxy(engine);

       // Queue up multiple pending operations
       const parsePromise = processor.parse(new Uint8Array([1, 2, 3]));
       const eofPromise = processor.notifyEof();
       const queryPromise = processor.query('SELECT * FROM dummy');

       // Verify that they are queued inside the engine
       expect(engine['pendingParses'].length).toBe(1);
       expect(engine['pendingEOFs'].length).toBe(1);
       expect(engine['pendingQueries'].length).toBe(1);

       // Trigger failure
       const failureMessage = 'Wasm worker crashed';
       engine.rejectAllPendingOperations(failureMessage);

       // Verify all queues are cleared
       expect(engine['pendingParses'].length).toBe(0);
       expect(engine['pendingEOFs'].length).toBe(0);
       expect(engine['pendingQueries'].length).toBe(0);

       // Verify all promises rejected with proper Error objects
       await expectAsync(parsePromise).toBeRejectedWithError(failureMessage);
       await expectAsync(eofPromise).toBeRejectedWithError(failureMessage);
       await expectAsync(queryPromise).toBeRejectedWithError(failureMessage);
     });
});

describe('Table/View Initialization Utilities', () => {
  let mockTraceProcessor: jasmine.SpyObj<TraceProcessor>;

  beforeEach(() => {
    mockTraceProcessor = jasmine.createSpyObj<TraceProcessor>(
        'TraceProcessor',
        ['query'],
    );
  });

  describe('isInitialized', () => {
    it('returns true if the table/view is already in sqlite_master',
       async () => {
         const fakeQueryResult =
             jasmine.createSpyObj('QueryResult', ['numRows']);
         fakeQueryResult.numRows.and.returnValue(1);
         mockTraceProcessor.query.and.returnValue(
             Promise.resolve(fakeQueryResult),
         );

         const result = await isInitialized(mockTraceProcessor, 'my_table');
         expect(result).toBe(true);
         expect(mockTraceProcessor.query)
             .toHaveBeenCalledWith(
                 'SELECT name FROM sqlite_master WHERE name=\'my_table\'',
             );
       });

    it('returns false if the table/view is not in sqlite_master', async () => {
      const fakeQueryResult = jasmine.createSpyObj('QueryResult', ['numRows']);
      fakeQueryResult.numRows.and.returnValue(0);
      mockTraceProcessor.query.and.returnValue(
          Promise.resolve(fakeQueryResult),
      );

      const result = await isInitialized(mockTraceProcessor, 'my_table');
      expect(result).toBe(false);
    });
  });

  describe('initializeTableOrViewIfNotExists', () => {
    it('runs the SQL query if the table/view is not initialized', async () => {
      const checkResult = jasmine.createSpyObj('QueryResult', ['numRows']);
      checkResult.numRows.and.returnValue(0);
      mockTraceProcessor.query.and.returnValues(
          Promise.resolve(checkResult),
          Promise.resolve(jasmine.createSpyObj('QueryResult', ['numRows'])),
      );

      await initializeTableOrViewIfNotExists(
          mockTraceProcessor,
          'my_table',
          'CREATE TABLE my_table',
      );
      expect(mockTraceProcessor.query).toHaveBeenCalledTimes(2);
      expect(mockTraceProcessor.query.calls.argsFor(1)[0])
          .toBe(
              'CREATE TABLE my_table',
          );
    });

    it('does not run the SQL query if the table/view is already initialized',
       async () => {
         const checkResult = jasmine.createSpyObj('QueryResult', ['numRows']);
         checkResult.numRows.and.returnValue(1);
         mockTraceProcessor.query.and.returnValue(Promise.resolve(checkResult));

         await initializeTableOrViewIfNotExists(
             mockTraceProcessor,
             'my_table',
             'CREATE TABLE my_table',
         );
         expect(mockTraceProcessor.query).toHaveBeenCalledTimes(1);
       });
  });

  describe('initializeTableIfNotExists', () => {
    it('delegates to initializeTableOrViewIfNotExists to initialize the table',
       async () => {
         const checkResult = jasmine.createSpyObj('QueryResult', ['numRows']);
         checkResult.numRows.and.returnValue(0);
         mockTraceProcessor.query.and.returnValues(
             Promise.resolve(checkResult),
             Promise.resolve(jasmine.createSpyObj('QueryResult', ['numRows'])),
         );

         await initializeTableIfNotExists(
             mockTraceProcessor,
             'my_table',
             'CREATE TABLE my_table',
         );
         expect(mockTraceProcessor.query).toHaveBeenCalledTimes(2);
         expect(mockTraceProcessor.query.calls.argsFor(1)[0])
             .toBe(
                 'CREATE TABLE my_table',
             );
       });
  });

  describe('initializeViewIfNotExists', () => {
    it('delegates to initializeTableOrViewIfNotExists to initialize the view',
       async () => {
         const checkResult = jasmine.createSpyObj('QueryResult', ['numRows']);
         checkResult.numRows.and.returnValue(0);
         mockTraceProcessor.query.and.returnValues(
             Promise.resolve(checkResult),
             Promise.resolve(jasmine.createSpyObj('QueryResult', ['numRows'])),
         );

         await initializeViewIfNotExists(
             mockTraceProcessor,
             'my_view',
             'CREATE VIEW my_view',
         );
         expect(mockTraceProcessor.query).toHaveBeenCalledTimes(2);
         expect(mockTraceProcessor.query.calls.argsFor(1)[0])
             .toBe(
                 'CREATE VIEW my_view',
             );
       });
  });
});

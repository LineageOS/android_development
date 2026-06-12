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

import {createZipArchive} from '@common/io';
import {getFixtureFile} from '@common/testing/io_helpers';
import {ASIA_TIMEZONE_INFO, makeConverterNoRteOffsets, timestampEqualityTester,} from '@common/time/testing/test_helpers';
import {TimezoneInfo} from '@common/time/time';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {UserWarning} from '@messaging/user_warning';
import {makeWarningInvalidPerfettoTrace} from '@parsers/helpers/warnings';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {FileReader} from '@trace_api/file_reader';
import {FilesSource} from '@trace_api/files_source';
import {ScreenRecordingOffsets} from '@trace_api/trace_metadata';
import {TraceType} from '@trace_api/trace_type';
import {makeSpyQueryResult, makeSpyRowIterator,} from '@trace_processor/testing/test_utils';
import {TraceProcessorProxy} from '@trace_processor/trace_processor';
import {BugreportFileSelected} from '@ui/shared/events/misc_events';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {Subject} from 'rxjs';

import {FileLoader, FileLoaderResult} from './file_loader';
import {ParsingErrorType} from './parsing_error_type';
import {ProtologStatName} from './protolog_stat_name';
import {TraceFileIdentifier} from './trace_file_identifier';
import {makeWarningCorruptedArchive, makeWarningNoValidFiles, makeWarningTraceProcessorError, makeWarningUnsupportedFileFormat,} from './warnings';

describe('FileLoader', () => {
  let legacySfFile: File;
  let legacyWmFile: File;
  let brMainEntryFile: File;
  let brCodenameFile: File;
  let brSfFile: File;
  let jpgFile: File;
  let perfettoFileProtolog: File;
  let elapsedFile: File;

  let progressSubject: Subject<ProgressUpdate>;
  let fileLoader: FileLoader;
  let userNotifierChecker: UserNotifierChecker;

  beforeAll(async () => {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    userNotifierChecker = new UserNotifierChecker();
    legacySfFile = await getFixtureFile(
        'traces/elapsed_and_real_timestamp/SurfaceFlinger.pb',
    );
    legacyWmFile = await getFixtureFile(
        'traces/elapsed_and_real_timestamp/WindowManager.pb',
    );
    brMainEntryFile = await getFixtureFile(
        'bugreports/main_entry.txt',
        'main_entry.txt',
    );
    brCodenameFile = await getFixtureFile(
        'bugreports/bugreport-codename_beta-UPB2.230407.019-2023-05-30-14-33-48.txt',
        'bugreport-codename_beta-UPB2.230407.019-2023-05-30-14-33-48.txt',
    );
    brSfFile = await getFixtureFile(
        'traces/perfetto/layers_trace.perfetto-trace',
        'FS/data/misc/wmtrace/surface_flinger.bp',
    );
    jpgFile = await getFixtureFile('invalid_files/winscope_homepage.jpg');
    perfettoFileProtolog = await getFixtureFile(
        'traces/perfetto/protolog.perfetto-trace',
    );
    elapsedFile = await getFixtureFile(
        'traces/elapsed_timestamp/SurfaceFlinger.pb',
    );
  });

  beforeEach(async () => {
    jasmine.addCustomEqualityTester(timestampEqualityTester);

    progressSubject = new Subject<ProgressUpdate>();
    spyOn(progressSubject, 'next');
    fileLoader = new FileLoader(makeConverterNoRteOffsets());
  });

  afterEach(() => {
    userNotifierChecker.expectNone();
    userNotifierChecker.reset();
  });

  it('can load valid trace files', async () => {
    const result = await loadFiles(
        [legacySfFile, legacyWmFile],
        FilesSource.TEST,
    );
    expectLoadResult(result, 2, []);
    const fileReaders = getAllReaders(result);
    expect(
        fileReaders.find((r) => r.getTraceType() === TraceType.WINDOW_MANAGER)
            ?.getLengthEntries(),
        )
        .toBeGreaterThan(0);
    expect(
        fileReaders.find((r) => r.getTraceType() === TraceType.SURFACE_FLINGER)
            ?.getLengthEntries(),
        )
        .toBeGreaterThan(0);
  });

  it('can load valid gzipped file and archive', async () => {
    const gzippedFile = await getFixtureFile('archives/WindowManager.pb.gz');
    const gzippedArchive = await getFixtureFile(
        'archives/WindowManager.zip.gz',
    );
    const result = await loadFiles(
        [gzippedFile, gzippedArchive],
        FilesSource.TEST,
    );

    expectLoadResult(result, 2, []);
    const fileReaders = getAllReaders(result);
    expect(
        fileReaders.every(
            (reader) => reader.getTraceType() === TraceType.WINDOW_MANAGER,
            ),
        )
        .toBeTrue();
  });

  it('detects bugreports and filters out files based on their directory',
     async () => {
       const bugreportFiles = [
         brMainEntryFile,
         brCodenameFile,
         brSfFile,
         await getFixtureFile(
             'traces/elapsed_and_real_timestamp/WindowManager.pb',
             'FS/data/misc/ignored-dir/window_manager.pb',
             ),
       ];

       const bugreportArchive = new File(
           [await createZipArchive(bugreportFiles)],
           'bugreport.zip',
       );

       // Corner case:
       // Another file is loaded along the bugreport -> the file must not be
       // ignored
       //
       // Note:
       // The even weirder corner case where two bugreports are loaded at the
       // same time is currently not properly handled.
       const otherFile = await getFixtureFile(
           'traces/elapsed_and_real_timestamp/InputMethodClients.pb',
           'would-be-ignored-if-was-in-bugreport-archive/input_method_clients.pb',
       );

       const result = await loadFiles([bugreportArchive, otherFile]);

       expectLoadResult(result, 2, [], ASIA_TIMEZONE_INFO);
       checkLoadedFileReaders(result, [
         TraceType.INPUT_METHOD_CLIENTS,
         TraceType.SURFACE_FLINGER,
       ]);
     });

  it('detects bugreports and extracts timezone info', async () => {
    const bugreportFiles = [brMainEntryFile, brCodenameFile, brSfFile];
    const bugreportArchive = new File(
        [await createZipArchive(bugreportFiles)],
        'bugreport.zip',
    );

    const result = await loadFiles([bugreportArchive]);
    expectLoadResult(result, 1, [], ASIA_TIMEZONE_INFO);
  });

  it('forwards winscope events to file identifier', async () => {
    const setEmitEventSpy = spyOn(
        TraceFileIdentifier.prototype,
        'setEmitEvent',
    );
    const emitEventSpy = jasmine.createSpy();
    fileLoader.setEmitEvent(emitEventSpy);
    expect(setEmitEventSpy).toHaveBeenCalledOnceWith(emitEventSpy);

    const onEventSpy = spyOn(TraceFileIdentifier.prototype, 'onWinscopeEvent');
    const testEvent = new BugreportFileSelected('f1');
    await fileLoader.onWinscopeEvent(testEvent);
    expect(onEventSpy).toHaveBeenCalledOnceWith(testEvent);
  });

  it('is robust to corrupted archive', async () => {
    const corruptedArchive = await getFixtureFile(
        'invalid_files/corrupted_archive.zip',
    );
    const result = await loadFiles([corruptedArchive]);
    expectLoadResult(result, 0, [
      makeWarningCorruptedArchive(corruptedArchive),
      makeWarningNoValidFiles(),
    ]);
  });

  it('is robust to invalid trace files', async () => {
    const invalidFiles = [jpgFile];
    const result = await loadFiles(invalidFiles);
    expectLoadResult(result, 0, [
      makeWarningUnsupportedFileFormat('winscope_homepage.jpg'),
    ]);
  });

  it('notifies for unsupported file uploaded with file', async () => {
    const result = await loadFiles([jpgFile, perfettoFileProtolog]);
    expectLoadResult(result, 1, [
      makeWarningUnsupportedFileFormat('winscope_homepage.jpg'),
    ]);
  });

  it('is robust to invalid perfetto trace files', async () => {
    const invalidFiles = [
      await getFixtureFile('invalid_files/invalid_protolog.perfetto-trace'),
    ];
    const result = await loadFiles(invalidFiles);
    expectLoadResult(result, 0, [
      makeWarningInvalidPerfettoTrace(
          'invalid_protolog.perfetto-trace',
          [
            'Perfetto trace has no Winscope trace entries',
          ]),
    ]);
  });

  it('surfaces information about packet loss', async () => {
    let result = await loadFiles([perfettoFileProtolog]);
    expect(result.lostPerfettoPackets).toBe(0);

    const spyIter = makeSpyRowIterator();
    spyIter.get.withArgs('value').and.returnValue(2n);
    const queryResultObj = makeSpyQueryResult(spyIter);
    queryResultObj.numRows.and.returnValue(1);

    const spy = spyOn(TraceProcessorProxy.prototype, 'query').and.callThrough();
    spy.withArgs(
           'SELECT name, value FROM stats ' +
               'WHERE name = \'traced_buf_trace_writer_packet_loss\'',
           )
        .and.returnValue(Promise.resolve(queryResultObj));
    result = await loadFiles([perfettoFileProtolog]);
    expect(result.lostPerfettoPackets).toBe(2);

    queryResultObj.numRows.and.returnValue(0);
    result = await loadFiles([
      perfettoFileProtolog
    ]);  // clears lost packets from previous load on overwrite
    expect(result.lostPerfettoPackets).toBe(0);

    queryResultObj.numRows.and.returnValue(1);
    result = await loadFiles([perfettoFileProtolog]);
    expect(result.lostPerfettoPackets).toBe(2);
  });

  it('surfaces information about trace processor errors for incomplete data',
     async () => {
       let result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors).toEqual(new Map());

       const spyIter = makeSpyRowIterator();
       spyIter.get.withArgs('name').and.returnValue('inputmethod_clients');
       const queryResultObj = makeSpyQueryResult(spyIter);
       queryResultObj.numRows.and.returnValue(1);

       const spy =
           spyOn(TraceProcessorProxy.prototype, 'query').and.callThrough();
       spy.withArgs(
              'SELECT name FROM stats ' +
                  'WHERE (name LIKE \'%winscope%\' OR name = \'android_input_event_parse_errors\') AND value > 0',
              )
           .and.returnValue(Promise.resolve(queryResultObj));
       result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors)
           .toEqual(
               new Map([
                 [
                   TraceType.INPUT_METHOD_CLIENTS,
                   [ParsingErrorType.DATA_INCOMPLETE]
                 ],
               ]),
           );

       userNotifierChecker.expectAdded([
         makeWarningTraceProcessorError(result.traceTypesWithParsingErrors),
       ]);

       userNotifierChecker.reset();
     });

  it('surfaces information about trace processor errors for decoding hash collision',
     async () => {
       let result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors).toEqual(new Map());

       const spyIter = makeSpyRowIterator();
       spyIter.get.withArgs('name').and.returnValue(
           ProtologStatName.MESSAGE_COLLISION);
       const queryResultObj = makeSpyQueryResult(spyIter);
       queryResultObj.numRows.and.returnValue(1);

       const spy =
           spyOn(TraceProcessorProxy.prototype, 'query').and.callThrough();
       spy.withArgs(
              'SELECT name FROM stats ' +
                  'WHERE (name LIKE \'%winscope%\' OR name = \'android_input_event_parse_errors\') AND value > 0',
              )
           .and.returnValue(Promise.resolve(queryResultObj));
       result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors)
           .toEqual(
               new Map([
                 [
                   TraceType.PROTO_LOG,
                   [ParsingErrorType.DECODING_HASH_COLLISION]
                 ],
               ]),
           );

       userNotifierChecker.expectAdded([
         makeWarningTraceProcessorError(result.traceTypesWithParsingErrors),
       ]);

       userNotifierChecker.reset();
     });

  it('surfaces information about both decoding hash collision and incomplete data',
     async () => {
       let result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors).toEqual(new Map());

       const spyIter = makeSpyRowIterator();

       const names = [
         ProtologStatName.MESSAGE_DECODING_FAILED,
         ProtologStatName.MESSAGE_COLLISION_RESOLVED,
         ProtologStatName.GROUP_TAG_COLLISION,
         ProtologStatName.MESSAGE_COLLISION,
       ];

       spyIter.get.withArgs('name').and.returnValues(...names);

       let iterationCount = 0;
       spyIter.valid.and.callFake(() => iterationCount < 4);
       spyIter.next.and.callFake(() => {
         iterationCount++;
       });

       const queryResultObj = makeSpyQueryResult(spyIter);
       queryResultObj.numRows.and.returnValue(4);

       const spy =
           spyOn(TraceProcessorProxy.prototype, 'query').and.callThrough();
       spy.withArgs(
              'SELECT name FROM stats ' +
                  'WHERE (name LIKE \'%winscope%\' OR name = \'android_input_event_parse_errors\') AND value > 0',
              )
           .and.returnValue(Promise.resolve(queryResultObj));
       result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors)
           .toEqual(
               new Map([
                 [
                   TraceType.PROTO_LOG,
                   [
                     ParsingErrorType.DATA_INCOMPLETE,
                     ParsingErrorType.DECODING_HASH_COLLISION,
                   ],
                 ],
               ]),
           );

       userNotifierChecker.expectAdded([
         makeWarningTraceProcessorError(result.traceTypesWithParsingErrors),
       ]);

       userNotifierChecker.reset();
     });

  it('does not surface information about trace processor errors for resolved hash collision',
     async () => {
       let result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors).toEqual(new Map());

       const spyIter = makeSpyRowIterator();
       spyIter.get.withArgs('name').and.returnValue(
           ProtologStatName.MESSAGE_COLLISION_RESOLVED);
       const queryResultObj = makeSpyQueryResult(spyIter);
       queryResultObj.numRows.and.returnValue(1);

       const spy =
           spyOn(TraceProcessorProxy.prototype, 'query').and.callThrough();
       spy.withArgs(
              'SELECT name FROM stats ' +
                  'WHERE (name LIKE \'%winscope%\' OR name = \'android_input_event_parse_errors\') AND value > 0',
              )
           .and.returnValue(Promise.resolve(queryResultObj));
       result = await loadFiles([perfettoFileProtolog]);
       expect(result.traceTypesWithParsingErrors.size).toBe(0);

       userNotifierChecker.expectAdded([
         makeWarningTraceProcessorError(result.traceTypesWithParsingErrors),
       ]);

       userNotifierChecker.reset();
     });

  it('is robust to mixed valid and invalid trace files', async () => {
    const files = [jpgFile, elapsedFile];
    const result = await loadFiles(files);
    expectLoadResult(result, 1, [
      makeWarningUnsupportedFileFormat('winscope_homepage.jpg'),
    ]);
  });

  it('creates file readers with correct trace type', async () => {
    const result = await loadFiles([legacySfFile, legacyWmFile]);
    expectLoadResult(result, 2, []);
    checkLoadedFileReaders(result, [
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
    ]);
  });

  it('creates screen recording using metadata', async () => {
    const screenRecording = await getFixtureFile(
        'traces/elapsed_and_real_timestamp/screen_recording_no_metadata.mp4',
    );
    const metadata = await getFixtureFile(
        'traces/elapsed_and_real_timestamp/screen_recording_metadata.json',
    );
    const result = await loadFiles([screenRecording, metadata]);
    const offsets: ScreenRecordingOffsets = {
      elapsedRealTimeNanos: 0n,
      realToElapsedTimeOffsetNanos: 1732721670187419904n,
    };
    expectLoadResult(result, 1, [], undefined, offsets);
  });

  async function loadFiles(
      files: File[],
      source: FilesSource = FilesSource.TEST,
      ): Promise<FileLoaderResult> {
    return await fileLoader.load(files, source, progressSubject);
  }

  function getAllReaders(result: FileLoaderResult): FileReader[] {
    return [...result.legacy, ...result.nonPerfetto, ...result.perfetto];
  }

  function expectLoadResult(
      result: FileLoaderResult,
      numberOfFileReaders: number,
      expectedWarnings: UserWarning[],
      timezoneInfo?: TimezoneInfo,
      offsets?: ScreenRecordingOffsets,
  ) {
    userNotifierChecker.expectAdded(expectedWarnings);
    userNotifierChecker.reset();
    expect(getAllReaders(result).length).toBe(numberOfFileReaders);
    if (!timezoneInfo && !offsets) {
      expect(result.metadata).toBeUndefined();
    } else {
      expect(result.metadata?.timezoneInfo).toEqual(timezoneInfo);
      expect(result.metadata?.screenRecordingOffsets).toEqual(offsets);
    }
  }

  function checkLoadedFileReaders(
      result: FileLoaderResult,
      types: TraceType[],
  ) {
    expect(getAllReaders(result).map((r) => r.getTraceType())).toEqual(types);
  }
});

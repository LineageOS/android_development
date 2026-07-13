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

import {RemoteToolDownloadStart, RemoteToolFilesReceived} from '@cross_tool/remote_tool_events';
import {TraceParamUrlResolver} from '@cross_tool/trace_param_url_resolver';
import {UserWarning} from '@messaging/user_warning';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {AppInitialized, AppLoadExternalTracesRequest} from '@ui/shared/events/app_events';
import {AppUrlParser} from '@url_parser/app_url_parser';

import {RemoteTraceBootstrapper} from './remote_trace_bootstrapper';

describe('RemoteTraceBootstrapper', () => {
  let emitEventSpy: jasmine.Spy;
  let userNotifierChecker: UserNotifierChecker;

  beforeEach(() => {
    emitEventSpy = jasmine.createSpy('emitEvent').and.resolveTo();
    userNotifierChecker = new UserNotifierChecker();
  });

  afterEach(() => {
    window.history.replaceState({}, '', window.location.pathname);
  });

  it('does nothing if url params are missing', async () => {
    window.history.replaceState({}, '', '?');
    const bootstrapper = new RemoteTraceBootstrapper(
        [new TraceParamUrlResolver()],
        [new TraceParamUrlResolver()],
    );
    bootstrapper.setEmitEvent(emitEventSpy);
    await bootstrapper.onWinscopeEvent(new AppInitialized());
    expect(emitEventSpy).not.toHaveBeenCalled();
  });

  it('returns early on AppInitialized if traceProcessorUrl is present', async () => {
    window.history.replaceState(
        {}, '',
        '?trace_processor_url=http://localhost:9001&trace_url=http://localhost/trace.pb');
    const bootstrapper = new RemoteTraceBootstrapper(
        [new TraceParamUrlResolver()],
        [new TraceParamUrlResolver()],
    );
    bootstrapper.setEmitEvent(emitEventSpy);
    await bootstrapper.onWinscopeEvent(new AppInitialized());
    expect(emitEventSpy).not.toHaveBeenCalled();
  });

  it('emits RemoteToolDownloadStart and RemoteToolFilesReceived when AppLoadExternalTracesRequest is received with trace_url',
     async () => {
       window.history.replaceState(
           {}, '', '?trace_url=http://localhost/trace.pb');
       const sampleFile =
           new File([new Uint8Array([1, 2, 3]).buffer], 'trace.pb');

       const bootstrapper = new RemoteTraceBootstrapper(
           [new TraceParamUrlResolver()],
           [new TraceParamUrlResolver()],
           () => Promise.resolve([sampleFile]),
       );
       bootstrapper.setEmitEvent(emitEventSpy);

       await bootstrapper.onWinscopeEvent(new AppLoadExternalTracesRequest());

       expect(emitEventSpy)
           .toHaveBeenCalledWith(
               new RemoteToolDownloadStart(),
           );
       expect(emitEventSpy)
           .toHaveBeenCalledWith(
               new RemoteToolFilesReceived([sampleFile]),
           );
     });

  it('emits RemoteToolFilesReceived with empty array if resolvers return empty array',
     async () => {
       window.history.replaceState({}, '', '?');
       const mockResolver = {
         resolve: (parser: AppUrlParser, onProgress?: (msg: string) => void) => {
           onProgress?.('Fetching...');
           return Promise.resolve([]);
         },
       };
       const bootstrapper = new RemoteTraceBootstrapper(
           [mockResolver],
           [],
           () => Promise.resolve([]),
       );
       bootstrapper.setEmitEvent(emitEventSpy);
       await bootstrapper.onWinscopeEvent(new AppInitialized());
       expect(emitEventSpy)
           .toHaveBeenCalledWith(new RemoteToolFilesReceived([]));
     });

  it('notifies user warning if downloaded files count differs from requested traces',
     async () => {
       window.history.replaceState(
           {}, '', '?trace_url=http://localhost/trace.pb');
         const bootstrapper = new RemoteTraceBootstrapper(
             [new TraceParamUrlResolver()],
             [],
             () => Promise.resolve([]),  // Returns 0 files for 1 requested trace
         );
         bootstrapper.setEmitEvent(emitEventSpy);
         await bootstrapper.onWinscopeEvent(new AppInitialized());
         userNotifierChecker.expectNotified([
           new UserWarning(
               'failed to load remote trace',
               'Failed to load some remote traces.',
           ),
         ]);
        expect(emitEventSpy)
            .toHaveBeenCalledWith(new RemoteToolFilesReceived([]));
     });
});

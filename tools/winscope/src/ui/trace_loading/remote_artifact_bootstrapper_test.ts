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

import {RemoteArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {RemoteToolFilesReceived, RemoteToolInitialized, RemoteToolWaitingForFiles} from '@cross_tool/remote_tool_events';

import {RemoteArtifactBootstrapper} from './remote_artifact_bootstrapper';

describe('RemoteArtifactBootstrapper', () => {
  let bootstrapper: RemoteArtifactBootstrapper;
  let emitEventSpy: jasmine.Spy;

  beforeEach(() => {
    bootstrapper = new RemoteArtifactBootstrapper();
    emitEventSpy = jasmine.createSpy('emitEvent').and.resolveTo();
  });

  it('returns false if request param is missing/null', async () => {
    const handled = await bootstrapper.bootstrap(null, null, emitEventSpy);
    expect(handled).toBeFalse();
    expect(emitEventSpy).not.toHaveBeenCalled();
  });

  it('returns true but does nothing if request artifacts are empty',
     async () => {
       const requestData = {artifacts: []};
       const handled = await bootstrapper.bootstrap(
           btoa(JSON.stringify(requestData)), null, emitEventSpy);
       expect(handled).toBeTrue();
       expect(emitEventSpy).not.toHaveBeenCalled();
     });

  it('successfully fetches bug and test artifacts and emits RemoteToolFilesReceived',
     async () => {
       const sampleFile =
           new File([new Uint8Array([1, 2, 3]).buffer], 'bug.zip');

       spyOn(RemoteArtifactFetcher.prototype, 'fetchArtifact')
           .and.resolveTo(
               sampleFile,
           );

       const requestData = {
         artifacts: [
           {
             name: 'bug.zip',
             source:
                 {type: 'ISSUE_TRACKER', issueId: '123', attachmentId: '456'},
           },
         ],
       };

       const handled = await bootstrapper.bootstrap(
           btoa(JSON.stringify(requestData)), null, emitEventSpy);

       expect(handled).toBeTrue();
       expect(emitEventSpy).toHaveBeenCalledWith(new RemoteToolInitialized());
       expect(emitEventSpy)
           .toHaveBeenCalledWith(new RemoteToolWaitingForFiles());
       expect(emitEventSpy)
           .toHaveBeenCalledWith(
               new RemoteToolFilesReceived([sampleFile]),
           );
     });
});

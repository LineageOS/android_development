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

import {RemoteArtifactSourceType} from '@compat/remote_artifact';
import {RemoteArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {UserWarning} from '@messaging/user_warning';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {UserNotifier} from '@services/user_notifier';
import {AppUrlParser} from '@url_parser/app_url_parser';

import {RemoteArtifactUrlResolver} from './remote_artifact_url_resolver';

describe('RemoteArtifactUrlResolver', () => {
  let resolver: RemoteArtifactUrlResolver;
  let userNotifierChecker: UserNotifierChecker;

  beforeEach(() => {
    userNotifierChecker = new UserNotifierChecker();
    resolver = new RemoteArtifactUrlResolver();
  });

  afterEach(() => {
    userNotifierChecker.expectNone();
  });

  it('returns undefined if request param is missing/null', async () => {
    const onProgress = jasmine.createSpy('onProgress');
    const traces = await resolver.resolve(new AppUrlParser(''), onProgress);
    expect(traces).toBeUndefined();
    expect(onProgress).not.toHaveBeenCalled();
  });

  it('returns undefined if request artifacts are empty', async () => {
    const requestData = {artifacts: []};
    const parser =
        new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
    const onProgress = jasmine.createSpy('onProgress');
    const traces = await resolver.resolve(parser, onProgress);
    expect(traces).toBeUndefined();
    expect(onProgress).not.toHaveBeenCalled();
  });

  it('invokes onProgress callback before resolving remote artifacts',
     async () => {
       spyOn(RemoteArtifactFetcher.prototype, 'resolveArtifactUrl')
           .and.resolveTo('https://dl/art');
       const requestData = {
         artifacts:
             [{name: 'art.zip', source: {type: 'ants', invocationId: '1'}}],
       };
       const parser =
           new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
       const onProgress = jasmine.createSpy('onProgress');
       await resolver.resolve(parser, onProgress);
       expect(onProgress).toHaveBeenCalledWith('Waiting for external files...');
     });

  it('successfully resolves bug and test artifacts and returns remote traces',
     async () => {
       spyOn(RemoteArtifactFetcher.prototype, 'resolveArtifactUrl')
           .and.callFake(async (name, source, invId) => {
             if (source?.type === RemoteArtifactSourceType.ISSUE_TRACKER) {
               return 'https://issuetracker.com/dl/bug';
             } else {
               return 'https://test.api/dl/test';
             }
           });

       const requestData = {
         artifacts: [
           {
             name: 'bug.zip',
             source: {
               type: RemoteArtifactSourceType.ISSUE_TRACKER,
               issueId: '123',
               attachmentId: '456'
             },
           },
           {
             name: 'test.zip',
             source: {type: RemoteArtifactSourceType.TEST, invocationId: '789'},
           },
         ],
       };

       const parser =
           new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
       const traces = await resolver.resolve(parser);

       expect(traces).toEqual([
         {url: 'https://issuetracker.com/dl/bug', name: 'bug.zip'},
         {url: 'https://test.api/dl/test', name: 'test.zip'},
       ]);
     });

  it('returns empty array and logs error if fetcher throws error', async () => {
    spyOn(RemoteArtifactFetcher.prototype, 'resolveArtifactUrl')
        .and.rejectWith(new Error('API failed'));

    const requestData = {
      artifacts: [
        {
          name: 'bug.zip',
          source: {type: 'ISSUE_TRACKER', issueId: '123', attachmentId: '456'},
        },
      ],
    };

    const parser =
        new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
    const traces = await resolver.resolve(parser);

    expect(traces).toEqual([]);
  });

  it('notifies user warning when permission denied error occurs', async () => {
    spyOn(RemoteArtifactFetcher.prototype, 'resolveArtifactUrl')
        .and.rejectWith(new Error('403 PERMISSION_DENIED'));

    const requestData = {
      artifacts: [
        {
          name: 'bug.zip',
          source: {type: 'ISSUE_TRACKER', issueId: '123', attachmentId: '456'},
        },
      ],
    };

    const parser =
        new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
    const traces = await resolver.resolve(parser);

    expect(traces).toEqual([]);
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted buganizer report',
          'Permission denied: You may be trying to access a restricted Buganizer report or attachment that your corporate account does not have permission to view. Please request access to the bug in Buganizer.',
          ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies user warning when 401 unauthorized error occurs', async () => {
    spyOn(RemoteArtifactFetcher.prototype, 'resolveArtifactUrl')
        .and.rejectWith(new Error('401 Unauthorized'));

    const requestData = {
      artifacts: [
        {
          name: 'bug.zip',
          source: {type: 'ISSUE_TRACKER', issueId: '123', attachmentId: '456'},
        },
      ],
    };

    const parser =
        new AppUrlParser(`?request=${btoa(JSON.stringify(requestData))}`);
    const traces = await resolver.resolve(parser);

    expect(traces).toEqual([]);
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted buganizer report',
          'Permission denied: You may be trying to access a restricted Buganizer report or attachment that your corporate account does not have permission to view. Please request access to the bug in Buganizer.',
          ),
    ]);
    userNotifierChecker.reset();
  });
});

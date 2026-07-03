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

import {AbtExtensionMessageType} from '@compat/abt_messages';
import {RemoteArtifactSourceType} from '@compat/remote_artifact';
import {AppUrlParser} from '@url_parser/app_url_parser';

import {AbtExtensionUrlResolver} from './abt_extension_url_resolver';

describe('AbtExtensionUrlResolver', () => {
  const validUrlPrefix =
      `?sourceType=${RemoteArtifactSourceType.ISSUE_TRACKER}`;
  const extAttachment = {
    name: 'extension_trace.pb',
    objectUrl: 'http://localhost/extension_trace.pb',
    author: 'test',
    restrictionSeverity: 1,
    resourceName: 'res',
    entityStatus: 0,
    attachmentId: 'att1',
    fileSize: 100,
  };

  let resolver: AbtExtensionUrlResolver;

  beforeEach(() => {
    resolver = new AbtExtensionUrlResolver();
  });

  it('returns undefined if source is not openFromExtension', async () => {
    const parser = new AppUrlParser('?source=other');
    const result = await resolver.resolve(parser);
    expect(result).toBeUndefined();
  });

  it('falls back to requestUrlFromExtension if sourceType is not ISSUE_TRACKER',
     async () => {
       const parser =
           new AppUrlParser('?source=openFromExtension&sourceType=other');
       const result = await resolver.resolve(parser);
       expect(result).toBeUndefined();
     });

  it('returns undefined if chrome is undefined', async () => {
    window.chrome = undefined as unknown as typeof chrome;
    const parser = new AppUrlParser(makeValidUrlNoIssue());
    const result = await resolver.resolve(parser);
    expect(result).toBeUndefined();
  });

  it('sends open request and returns remote traces on response', async () => {
    window.chrome = {
      runtime: {
        sendMessage:
            jasmine.createSpy('sendMessage')
                .and.callFake(
                    (extensionId, message, callback) => {
                      callback({
                        action: AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE,
                        issueId: '123',
                        attachments: [extAttachment],
                      });
                    },
                    ),
      },
    } as unknown as typeof chrome;

    const parser = new AppUrlParser(makeValidUrlNoIssue());
    const result = await resolver.resolve(parser);

    expect(result).toEqual([
      {url: extAttachment.objectUrl, name: extAttachment.name},
    ]);
  });

  it('returns undefined if sendMessage callback receives undefined message',
     async () => {
       window.chrome = {
         runtime: {
           sendMessage: jasmine.createSpy('sendMessage')
                            .and.callFake((id, msg, cb) => cb(undefined)),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser(makeValidUrlNoIssue());
       const result = await resolver.resolve(parser);
       expect(result).toBeUndefined();
     });

  it('returns undefined if sendMessage callback receives unexpected message action',
     async () => {
       window.chrome = {
         runtime: {
           sendMessage:
               jasmine.createSpy('sendMessage')
                   .and.callFake((id, msg, cb) => cb({action: 'UNKNOWN'})),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser(makeValidUrlNoIssue());
       const result = await resolver.resolve(parser);
       expect(result).toBeUndefined();
     });

  it('logs warning and returns undefined if chrome runtime lastError is set',
     async () => {
       window.chrome = {
         runtime: {
           lastError: {message: 'Protocol failure'},
           sendMessage: jasmine.createSpy('sendMessage')
                            .and.callFake((id, msg, cb) => cb(undefined)),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser(makeValidUrlNoIssue());
       const result = await resolver.resolve(parser);
       expect(result).toBeUndefined();
     });

  function makeValidUrlNoIssue() {
    return `${validUrlPrefix}&source=openFromExtension`;
  }
});

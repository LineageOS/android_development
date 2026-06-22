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
import {AppUrlParser} from '@url_parser/app_url_parser';

import {AbtExtensionUrlResolver} from './abt_extension_url_resolver';

describe('AbtExtensionUrlResolver', () => {
  let resolver: AbtExtensionUrlResolver;

  beforeEach(() => {
    resolver = new AbtExtensionUrlResolver();
  });

  it('returns undefined if source is not openFromExtension', async () => {
    const parser = new AppUrlParser('?source=other');
    const result = await resolver.resolve(parser);
    expect(result).toBeUndefined();
  });

  it('returns empty array if chrome is undefined', async () => {
    window.chrome = undefined as unknown as typeof chrome;
    const parser = new AppUrlParser('?source=openFromExtension');
    const result = await resolver.resolve(parser);
    expect(result).toEqual([]);
  });

  it('sends open request and returns remote traces on response', async () => {
    const attachment = {
      name: 'trace.pb',
      objectUrl: 'http://localhost/trace.pb',
      author: 'test',
      restrictionSeverity: 1,
      resourceName: 'res',
      entityStatus: 0,
      attachmentId: 'att1',
      fileSize: 100,
    };

    window.chrome = {
      runtime: {
        sendMessage:
            jasmine.createSpy('sendMessage')
                .and.callFake(
                    (extensionId, message, callback) => {
                      callback({
                        action: AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE,
                        issueId: '123',
                        attachments: [attachment],
                      });
                    },
                    ),
      },
    } as unknown as typeof chrome;

    const parser = new AppUrlParser('?source=openFromExtension');
    const result = await resolver.resolve(parser);

    expect(result).toEqual([
      {url: 'http://localhost/trace.pb', name: 'trace.pb'},
    ]);
  });

  it('returns empty array if sendMessage callback receives undefined message',
     async () => {
       window.chrome = {
         runtime: {
           sendMessage: jasmine.createSpy('sendMessage')
                            .and.callFake((id, msg, cb) => cb(undefined)),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser('?source=openFromExtension');
       const result = await resolver.resolve(parser);
       expect(result).toEqual([]);
     });

  it('returns empty array if sendMessage callback receives unexpected message action',
     async () => {
       window.chrome = {
         runtime: {
           sendMessage:
               jasmine.createSpy('sendMessage')
                   .and.callFake((id, msg, cb) => cb({action: 'UNKNOWN'})),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser('?source=openFromExtension');
       const result = await resolver.resolve(parser);
       expect(result).toEqual([]);
     });

  it('logs warning and returns empty array if chrome runtime lastError is set',
     async () => {
       window.chrome = {
         runtime: {
           lastError: {message: 'Protocol failure'},
           sendMessage: jasmine.createSpy('sendMessage')
                            .and.callFake((id, msg, cb) => cb(undefined)),
         },
       } as unknown as typeof chrome;

       const parser = new AppUrlParser('?source=openFromExtension');
       const result = await resolver.resolve(parser);
       expect(result).toEqual([]);
     });
});

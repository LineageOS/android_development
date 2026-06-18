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

import {RemoteToolDownloadStart, RemoteToolInitialized, RemoteToolWaitingForFiles} from '@cross_tool/remote_tool_events';

import {AbtExtensionBootstrapper} from './abt_extension_bootstrapper';
import {MessageType as AbtExtensionMessageType} from './messages';

describe('AbtExtensionBootstrapper', () => {
  let bootstrapper: AbtExtensionBootstrapper;
  let emitEventSpy: jasmine.Spy;

  beforeEach(() => {
    bootstrapper = new AbtExtensionBootstrapper();
    emitEventSpy = jasmine.createSpy('emitEvent').and.resolveTo();
  });

  it('does nothing if chrome is undefined', async () => {
    window.chrome = undefined as unknown as typeof chrome;
    await bootstrapper.bootstrap(emitEventSpy);
    expect(emitEventSpy).not.toHaveBeenCalled();
  });

  it('sends open request and emits RemoteToolDownloadStart on response',
     async () => {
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
                           action:
                               AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE,
                           issueId: '123',
                           attachments: [attachment],
                         });
                       },
                       ),
         },
       } as unknown as typeof chrome;

       await bootstrapper.bootstrap(emitEventSpy);

       expect(emitEventSpy).toHaveBeenCalledWith(new RemoteToolInitialized());
       expect(emitEventSpy)
           .toHaveBeenCalledWith(new RemoteToolWaitingForFiles());
       expect(emitEventSpy)
           .toHaveBeenCalledWith(
               new RemoteToolDownloadStart(
                   [{url: 'http://localhost/trace.pb', name: 'trace.pb'}]),
           );
     });
});

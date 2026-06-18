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

import {getLogger, Logger} from '@compat/logging';
import {RemoteToolDownloadStart, RemoteToolInitialized, RemoteToolWaitingForFiles} from '@cross_tool/remote_tool_events';
import {EmitEvent} from '@messaging/winscope_event_emitter';

import {MessageType as AbtExtensionMessageType, OpenBuganizerResponse, OpenRequest, WebCommandMessage} from './messages';

export class AbtExtensionBootstrapper {
  static readonly ABT_EXTENSION_ID = 'mbbaofdfoekifkfpgehgffcpagbbjkmj';

  constructor(
      private readonly logger: Logger = getLogger('AbtExtensionBootstrapper')) {
  }

  async bootstrap(emitEvent: EmitEvent) {
    if (!chrome) {
      return;
    }

    await emitEvent(new RemoteToolInitialized());
    await emitEvent(new RemoteToolWaitingForFiles());

    const openRequestMessage: OpenRequest = {
      action: AbtExtensionMessageType.OPEN_REQUEST,
    };

    if (chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage(
          AbtExtensionBootstrapper.ABT_EXTENSION_ID,
          openRequestMessage,
          async (message: WebCommandMessage|undefined) =>
              await this.onAbtMessageReceived(message, emitEvent),
      );
    } else {
      this.logger.warn(
          'chrome.runtime.sendMessage is unavailable in this context');
    }
  }

  private async onAbtMessageReceived(
      message: WebCommandMessage|undefined, emitEvent: EmitEvent) {
    try {
      if (chrome?.runtime?.lastError) {
        this.logger.warn(
            'ABT chrome extension protocol error: ' +
            chrome.runtime.lastError.message);
      }
      if (!message) {
        this.logger.warn(
            'ABT chrome extension protocol received undefined or empty message');
        return;
      }
      if (this.isOpenFromBuganizerResponseMessage(message)) {
        await this.onOpenFromBuganizerResponseMessageReceived(
            message, emitEvent);
      } else {
        this.logger.warn(
            'ABT chrome extension protocol received unexpected message: ' +
            JSON.stringify(message));
      }
    } catch (e) {
      this.logger.error(
          'ABT chrome extension protocol failed to process message', e);
    }
  }

  private async onOpenFromBuganizerResponseMessageReceived(
      message: OpenBuganizerResponse, emitEvent: EmitEvent) {
    this.logger.info(
        'ABT chrome extension protocol received OpenBuganizerResponse message');

    if (message.attachments.length === 0) {
      this.logger.warn('ABT chrome extension protocol received no attachments');
    }

    const rTraces = message.attachments.map((a) => ({
                                              url: a.objectUrl,
                                              name: a.name,
                                            }));

    await emitEvent(new RemoteToolDownloadStart(rTraces));
  }

  private isOpenFromBuganizerResponseMessage(
      message: WebCommandMessage|undefined): message is OpenBuganizerResponse {
    return message?.action === AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE;
  }
}

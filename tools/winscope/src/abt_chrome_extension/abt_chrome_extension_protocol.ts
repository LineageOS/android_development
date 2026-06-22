/*
 * Copyright (C) 2022 The Android Open Source Project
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

import {AbtExtensionMessageType, OpenBuganizerResponse, OpenRequest, WebCommandMessage,} from '@compat/abt_messages';
import {getLogger, Logger} from '@compat/logging';
import {RemoteToolDownloadStart, RemoteToolInitialized, RemoteToolWaitingForFiles,} from '@cross_tool/remote_tool_events';
import {WinscopeEvent} from '@messaging/winscope_event';
import {EmitEvent, WinscopeEventEmitter,} from '@messaging/winscope_event_emitter';
import {WinscopeEventListener} from '@messaging/winscope_event_listener';
import {AppInitialized} from '@ui/shared/events/app_events';

/**
 * Protocol for communication between Winscope and the ABT Chrome extension.
 *
 * The extension is used to download traces from Buganizer.
 */
export class AbtChromeExtensionProtocol implements WinscopeEventEmitter,
                                                   WinscopeEventListener {
  static readonly ABT_EXTENSION_ID = 'mbbaofdfoekifkfpgehgffcpagbbjkmj';

  private emitEvent: EmitEvent = () => Promise.resolve();

  constructor(
      private readonly logger: Logger = getLogger('AbtChromeExtensionProtocol'),
  ) {}

  setEmitEvent(callback: EmitEvent) {
    this.emitEvent = callback;
  }

  async onWinscopeEvent(event: WinscopeEvent) {
    if (event instanceof AppInitialized) {
      return await this.onAppInitialized();
    }
  }

  private async onAppInitialized() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('source') !== 'openFromExtension' || !chrome) {
      return;
    }

    await this.emitEvent(new RemoteToolInitialized());
    await this.emitEvent(new RemoteToolWaitingForFiles());

    const openRequestMessage: OpenRequest = {
      action: AbtExtensionMessageType.OPEN_REQUEST,
    };

    if (chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage(
          AbtChromeExtensionProtocol.ABT_EXTENSION_ID,
          openRequestMessage,
          async (message) => await this.onMessageReceived(message),
      );
    } else {
      console.warn('chrome.runtime.sendMessage is unavailable in this context');
    }
  }

  private async onMessageReceived(message: WebCommandMessage|undefined) {
    try {
      if (chrome?.runtime?.lastError) {
        console.warn(
            'ABT chrome extension protocol error: ',
            chrome.runtime.lastError.message,
        );
      }
      if (!message) {
        console.warn(
            'ABT chrome extension protocol received undefined or empty message',
        );
        return;
      }
      if (this.isOpenFromBuganizerResponseMessage(message)) {
        await this.onOpenFromBuganizerResponseMessageReceived(message);
      } else {
        console.warn(
            'ABT chrome extension protocol received unexpected message: ',
            message,
        );
      }
    } catch (e) {
      console.error(
          'ABT chrome extension protocol failed to process message: ',
          e,
      );
      console.log(
          'ABT chrome extension protocol unable to process message: ',
          message,
      );
    }
  }

  private async onOpenFromBuganizerResponseMessageReceived(
      message: OpenBuganizerResponse,
  ) {
    console.info(
        'ABT chrome extension protocol received OpenBuganizerResponse message: ',
        message,
    );

    if (message.attachments.length === 0) {
      console.warn('ABT chrome extension protocol received no attachments');
    }

    const rTraces = message.attachments.map((a) => ({
                                              url: a.objectUrl,
                                              name: a.name,
                                            }));
    await this.emitEvent(new RemoteToolDownloadStart(rTraces));
  }

  private isOpenFromBuganizerResponseMessage(
      message: WebCommandMessage|undefined,
      ): message is OpenBuganizerResponse {
    return message?.action === AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE;
  }
}

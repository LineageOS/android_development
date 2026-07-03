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

import {AbtExtensionMessageType, OpenBuganizerResponse, OpenRequest, WebCommandMessage} from '@compat/abt_messages';
import {getLogger, Logger} from '@compat/logging';
import {RemoteTraceUrl} from '@cross_tool/remote_trace_url';
import {RemoteTraceUrlResolver} from '@cross_tool/remote_trace_url_resolver';
import {AppUrlParser} from '@url_parser/app_url_parser';

/**
 * Resolver for remote trace URLs that are downloaded through the ABT Chrome
 * extension.
 */
export class AbtExtensionUrlResolver implements RemoteTraceUrlResolver {
  static readonly ABT_EXTENSION_ID = 'mbbaofdfoekifkfpgehgffcpagbbjkmj';

  constructor(
      private readonly logger: Logger = getLogger('AbtExtensionUrlResolver'),
  ) {}

  async resolve(
      urlParser: AppUrlParser,
      onProgress?: (message: string) => void,
      ): Promise<RemoteTraceUrl[]|undefined> {
    if (urlParser.getSource() !== 'openFromExtension') {
      return undefined;
    }
    onProgress?.('Waiting for external files...');
    return await this.requestUrlFromExtension();
  }

  private async requestUrlFromExtension(): Promise<RemoteTraceUrl[]|undefined> {
    if (!chrome || !chrome.runtime?.sendMessage) {
      this.logger.warn(
          'chrome.runtime.sendMessage is unavailable in this context');
      return undefined;
    }

    const openRequestMessage: OpenRequest = {
      action: AbtExtensionMessageType.OPEN_REQUEST,
    };

    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
          AbtExtensionUrlResolver.ABT_EXTENSION_ID,
          openRequestMessage,
          (message: WebCommandMessage|undefined) => {
            if (chrome?.runtime?.lastError) {
              this.logger.warn(
                  'ABT chrome extension protocol error: ' +
                  chrome.runtime.lastError.message);
            }
            if (!message) {
              this.logger.warn(
                  'ABT chrome extension protocol received undefined or empty message');
              resolve(undefined);
              return;
            }
            if (this.isOpenFromBuganizerResponseMessage(message)) {
              this.logger.info(
                  'ABT chrome extension protocol received OpenBuganizerResponse message');
              if (message.attachments.length === 0) {
                this.logger.warn(
                    'ABT chrome extension protocol received no attachments');
              }
              const rTraces = message.attachments.map((a) => ({
                                                        url: a.objectUrl,
                                                        name: a.name,
                                                      }));
              resolve(rTraces);
            } else {
              this.logger.warn(
                  'ABT chrome extension protocol received unexpected message: ' +
                  JSON.stringify(message));
              resolve(undefined);
            }
          },
      );
    });
  }

  private isOpenFromBuganizerResponseMessage(
      message: WebCommandMessage|undefined): message is OpenBuganizerResponse {
    return message?.action === AbtExtensionMessageType.OPEN_BUGANIZER_RESPONSE;
  }
}

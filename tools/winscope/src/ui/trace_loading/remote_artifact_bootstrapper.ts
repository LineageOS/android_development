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
import {decodeRequest, RemoteArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {RemoteToolFilesReceived, RemoteToolInitialized, RemoteToolWaitingForFiles} from '@cross_tool/remote_tool_events';
import {EmitEvent} from '@messaging/winscope_event_emitter';
import {ArtifactIdentifier, RequestData} from '@url_parser/url_request_data';

export class RemoteArtifactBootstrapper {
  private readonly remoteArtifactFetcher = new RemoteArtifactFetcher();

  constructor(
      private readonly logger:
          Logger = getLogger('RemoteArtifactBootstrapper')) {}

  async bootstrap(
      requestParam: string|null, encoding: string|null,
      emitEvent: EmitEvent): Promise<boolean> {
    if (!requestParam) {
      return false;
    }

    let decodedRequest: string;
    try {
      decodedRequest = await decodeRequest(requestParam, encoding);
    } catch (e) {
      this.logger.error('Failed to decode request parameter', e);
      return true;
    }

    let requestData: RequestData;
    try {
      requestData = JSON.parse(decodedRequest) as RequestData;
    } catch (e) {
      this.logger.error('Failed to parse request JSON', e);
      return true;
    }

    if (!requestData.artifacts || requestData.artifacts.length === 0) {
      return true;
    }

    await emitEvent(new RemoteToolInitialized());
    await emitEvent(new RemoteToolWaitingForFiles());

    try {
      const filePromises =
          requestData.artifacts.map(async (artifact: ArtifactIdentifier) => {
            return await this.remoteArtifactFetcher.fetchArtifact(
                artifact.name,
                artifact.source,
                artifact.invocationId,
            );
          });

      const files = await Promise.all(filePromises);
      await emitEvent(new RemoteToolFilesReceived(files));
    } catch (e) {
      this.logger.error('Failed to fetch remote artifacts', e);
    }

    return true;
  }
}

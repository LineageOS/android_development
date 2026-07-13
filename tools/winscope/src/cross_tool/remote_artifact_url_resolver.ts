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
import {IssueTrackerRemoteArtifactSource, RemoteArtifactSourceType} from '@compat/remote_artifact';
import {RemoteArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {AppUrlParser} from '@url_parser/app_url_parser';
import {ArtifactIdentifier} from '@url_parser/url_request_data';

import {handleRemoteArtifactFetchError} from './error_handler';
import {RemoteTraceUrl} from './remote_trace_url';
import {RemoteTraceUrlResolver} from './remote_trace_url_resolver';

/**
 * Resolver that parses remote artifacts from the URL.
 */
export class RemoteArtifactUrlResolver implements RemoteTraceUrlResolver {
  constructor(
      private readonly logger:
          Logger = getLogger('RemoteArtifactUrlResolver')) {}

  async resolve(
      urlParser: AppUrlParser,
      onProgress?: (message: string) => void,
      ): Promise<RemoteTraceUrl[]|undefined> {
    const requestData = await urlParser.getEncodedRequestData();
    if (!requestData || !requestData.artifacts ||
        requestData.artifacts.length === 0) {
      return undefined;
    }

    onProgress?.('Waiting for external files...');
    const fetcher = new RemoteArtifactFetcher();
    try {
      const urlPromises =
          requestData.artifacts.map(async (artifact: ArtifactIdentifier) => {
            const resolved = await fetcher.resolveArtifactUrl(
                artifact.name,
                artifact.source,
                artifact.invocationId,
            );
            return {url: resolved.url, name: resolved.name || artifact.name};
          });

      const traces = await Promise.all(urlPromises);
      return traces;
    } catch (e) {
      this.logger.error('Failed to resolve remote artifacts', e);
      const issueTrackerSource =
          requestData.artifacts
              .find(
                  (art) => art.source?.type ===
                      RemoteArtifactSourceType.ISSUE_TRACKER,
                  )
              ?.source;
      const issueId =
          issueTrackerSource?.type === RemoteArtifactSourceType.ISSUE_TRACKER ?
          issueTrackerSource.issueId :
          undefined;
      const attachmentIds =
          requestData.artifacts.map((art) => art.source)
              .filter(
                  (source): source is IssueTrackerRemoteArtifactSource =>
                      source?.type === RemoteArtifactSourceType.ISSUE_TRACKER,
                  )
              .map((source) => source.attachmentId);
      handleRemoteArtifactFetchError(e, issueId, attachmentIds);
      return [];
    }
  }
}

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
import {RemoteArtifactSourceType} from '@compat/remote_artifact';
import {IssueTrackerArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {AppUrlParser} from '@url_parser/app_url_parser';

import {handleRemoteArtifactFetchError} from './error_handler';
import {RemoteTraceUrl} from './remote_trace_url';
import {RemoteTraceUrlResolver} from './remote_trace_url_resolver';

/**
 * Resolver that fetches remote artifact URLs from Issue Tracker.
 */
export class IssueTrackerUrlResolver implements RemoteTraceUrlResolver {
  constructor(
    private readonly showPopupBlockedDialog: () => Promise<boolean>,
    private readonly logger: Logger = getLogger('IssueTrackerUrlResolver'),
  ) {}

  async resolve(
    urlParser: AppUrlParser,
    onProgress?: (message: string) => void,
  ): Promise<RemoteTraceUrl[] | undefined> {
    const isIssueTrackerSource =
      urlParser.getSourceType() === RemoteArtifactSourceType.ISSUE_TRACKER;
    const issueId = urlParser.getIssueId();
    const attachmentIds = urlParser.getAttachmentIds();

    if (
      !issueId ||
      !attachmentIds ||
      attachmentIds.length === 0 ||
      !isIssueTrackerSource
    ) {
      return undefined;
    }

    try {
      onProgress?.('Fetching external files...');
      const urls = await this.fetchRemoteArtifactUrls(issueId, attachmentIds);
      if (urls.length > 0) {
        return urls;
      }
    } catch (e) {
      this.logger.warn(
        'Failed to fetch from Issue Tracker: ' + (e as Error).message,
      );
      handleRemoteArtifactFetchError(e, issueId, attachmentIds);
    }

    return undefined;
  }

  private async fetchRemoteArtifactUrls(
    issueId: string,
    attachmentIds: string[],
    forceInteractive = false,
  ): Promise<RemoteTraceUrl[]> {
    const fetcher = new IssueTrackerArtifactFetcher();
    try {
      const urlPromises = attachmentIds.map(async (attachmentId) => {
        return await fetcher.resolve(issueId, attachmentId, forceInteractive);
      });
      return await Promise.all(urlPromises);
    } catch (e) {
      this.logger.error(
        'Failed to resolve Issue Tracker artifacts from URL parameters',
        e,
      );
      const isPopupError =
        e instanceof Error && e.message === 'popup_failed_to_open';
      if (isPopupError) {
        const retry = await this.showPopupBlockedDialog();
        if (retry) {
          return await this.fetchRemoteArtifactUrls(
            issueId,
            attachmentIds,
            true,
          );
        }
        throw new Error('user_cancelled');
      }
      throw e;
    }
  }
}

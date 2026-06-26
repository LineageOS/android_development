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

import {assertDefined} from '@common/assert';
import {getRootUrl} from '@common/window';
import {RemoteArtifactSourceType} from '@compat/remote_artifact';
import {TraceType} from '@trace_api/trace_type';
import {RequestData} from '@url_parser/url_request_data';

export class ShareLinkBuilder {
  constructor(
      private readonly urlRequestData: RequestData|undefined,
      private readonly reportedParentOrigin: string|undefined,
      private readonly isInsideWinscopeProxyFrame: boolean,
      private readonly issueId?: string,
      private readonly attachmentIds?: string[],
      private readonly sourceType?: string,
  ) {}

  canShareLink(): boolean {
    return this.hasRequestData() || this.hasIssueTrackerParams();
  }

  buildShareLink(
      selectedOptions: string[],
      currentTimestampNs: string|undefined,
      activeTraceType: TraceType|undefined,
      searchQueries: string[],
      bookmarks: string[],
      ): string {
    if (selectedOptions.length === 0 && !this.canShareLink()) {
      return '';
    }

    const newRequest: RequestData = {
      artifacts: this.urlRequestData?.artifacts ?? [],
    };
    if (this.urlRequestData?.openedWithArtifacts !== undefined) {
      newRequest.openedWithArtifacts = this.urlRequestData.openedWithArtifacts;
    }

    if (newRequest.artifacts.length === 0 && this.hasIssueTrackerParams()) {
      const issueId = assertDefined(this.issueId);
      const attachmentIds = assertDefined(this.attachmentIds);
      newRequest.artifacts =
          attachmentIds.map((attachmentId) => ({
                              name: `attachment_${attachmentId}`,
                              source: {
                                type: RemoteArtifactSourceType.ISSUE_TRACKER,
                                issueId,
                                attachmentId,
                              },
                            }));
    }

    if (this.urlRequestData?.testMode) {
      newRequest.testMode = this.urlRequestData.testMode;
    }

    if (selectedOptions.includes('location')) {
      newRequest.timestamp = currentTimestampNs;
      newRequest.traceType = activeTraceType;
    }

    if (selectedOptions.includes('searchQueries') && searchQueries.length > 0) {
      newRequest.searchQueries = searchQueries;
    }

    if (selectedOptions.includes('bookmarks') && bookmarks.length > 0) {
      newRequest.bookmarks = bookmarks;
    }

    const params = new URLSearchParams();
    const jsonString = JSON.stringify(newRequest);
    const bytes = new TextEncoder().encode(jsonString);
    const binString = Array
                          .from(
                              bytes,
                              (byte) => String.fromCharCode(byte),
                              )
                          .join('');
    const base64 = btoa(binString);

    params.set('request', base64);

    const baseUrl =
        (this.isInsideWinscopeProxyFrame ? this.reportedParentOrigin : null) ||
        getRootUrl();
    return `${baseUrl}?${params.toString()}`;
  }

  private hasIssueTrackerParams(): boolean {
    return this.sourceType === RemoteArtifactSourceType.ISSUE_TRACKER &&
        !!this.issueId && !!this.attachmentIds && this.attachmentIds.length > 0;
  }

  private hasRequestData(): boolean {
    return (this.urlRequestData?.openedWithArtifacts) ||
        ((this.urlRequestData?.artifacts?.length ?? 0) > 0);
  }
}

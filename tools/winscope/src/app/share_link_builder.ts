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

import {getRootUrl} from '@common/window';
import {TraceType} from '@trace_api/trace_type';
import {RequestData} from '@url_parser/url_request_data';

export class ShareLinkBuilder {
  constructor(
      private readonly proxyRequest: RequestData|undefined,
      private readonly reportedParentOrigin: string|undefined,
      private readonly isInsideWinscopeProxyFrame: boolean,
  ) {}

  canShareLink(): boolean {
    if (!this.isInsideWinscopeProxyFrame) {
      return false;
    }
    return this.proxyRequest?.openedWithArtifacts ?? false;
  }

  buildShareLink(
      selectedOptions: string[],
      currentTimestampNs: string|undefined,
      activeTraceType: TraceType|undefined,
      searchQueries: string[],
      bookmarks: string[],
      ): string {
    if (selectedOptions.length === 0) {
      return '';
    }

    const newRequest: RequestData = {
      artifacts: this.proxyRequest?.artifacts ?? [],
    };

    if (this.proxyRequest?.testMode) {
      newRequest.testMode = this.proxyRequest.testMode;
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
}

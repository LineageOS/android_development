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

import {getLogger} from '@compat/logging';

import {IsAllowedOptions, originAllowList} from './origin_allow_list';
import {RemoteTraceUrl} from './remote_trace_url';

/**
 * Fetches a list of remote traces and returns them as an array of files.
 */
export async function fetchRemoteTraces(rTraces: RemoteTraceUrl[]):
    Promise<File[]> {
  const filesBlobPromises = rTraces.map(async (rTrace) => {
    return await fetchTrace(rTrace.url, rTrace.name);
  });
  const files = (await Promise.all(filesBlobPromises))
                    .filter((file): file is File => file !== undefined);
  return files;
}

async function fetchTrace(
    traceUrl: string,
    filename?: string,
    ): Promise<File|undefined> {
  try {
    const url = new URL(traceUrl);
    if (!isAllowedTraceUrl(url)) {
      getLogger('remote_trace_fetcher')
          .error('trace_url origin is not allowed');
      return undefined;
    }

    let resolvedFilename = undefined;
    try {
      const urlFilename = url.searchParams.get('filename');
      if (urlFilename) {
        resolvedFilename = decodeURIComponent(urlFilename);
      }
    } catch (_) {}
    resolvedFilename =
        resolvedFilename || filename || url.pathname.split('/').pop() || 'winscope_trace.zip';

    const response = await fetch(traceUrl);
    if (!response.ok) {
      throw new Error(`Failed to fetch trace from ${traceUrl}`);
    }
    const blob = await response.blob();
    // Note: SafeUrl wrappers (such as Closure's safeurl.js) can wrap blob
    // URLs with an incorrect media type (e.g., always set to "image/png"
    // for strict origin security validation). Clearing this incorrect type
    // prevents downstream trace parser checks from being confused.
    const type = blob.type === 'image/png' ? '' : blob.type;
    return new File([blob], resolvedFilename, {type});
  } catch (error) {
    getLogger('remote_trace_fetcher')
        .error(
            'Error loading trace from trace_url',
            error,
        );
    return undefined;
  }
}

function isAllowedTraceUrl(url: URL): boolean {
  if (url.protocol !== 'http:' && url.protocol !== 'https:' &&
      url.protocol !== 'blob:') {
    return false;
  }
  let origin = url.origin;
  if (url.protocol === 'blob:') {
    try {
      const pathnameUrl = new URL(url.pathname);
      origin = pathnameUrl.origin;
    } catch (_) {
      // fallback to url.origin
    }
  }
  const options: IsAllowedOptions = {
    allowLocalhost: true,
    allowExtension: true,
  };
  return originAllowList.isAllowed(origin, undefined, options);
}

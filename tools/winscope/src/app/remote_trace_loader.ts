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
import {originAllowList} from '@cross_tool/origin_allow_list';

export class RemoteTraceLoader {
  async fetchTrace(traceUrl: string): Promise<File | undefined> {
    try {
      const url = new URL(traceUrl);
      if (!this.isAllowedTraceUrl(url)) {
        getLogger('RemoteTraceLoader').error('trace_url origin is not allowed');
        return undefined;
      }

      const filename = url.pathname.split('/').pop() || 'winscope_trace.zip';

      const response = await fetch(traceUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch trace from ${traceUrl}`);
      }
      const blob = await response.blob();
      return new File([blob], filename, {type: blob.type});
    } catch (error) {
      getLogger('RemoteTraceLoader').error(
        'Error loading trace from trace_url',
        error,
      );
      return undefined;
    }
  }

  private isAllowedTraceUrl(url: URL): boolean {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return false;
    }
    return originAllowList.isAllowed(url.origin, undefined, {
      allowLocalhost: true,
    });
  }
}

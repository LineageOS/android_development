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

import {AppUrlParser} from '@url_parser/app_url_parser';

import {RemoteTraceUrl} from './remote_trace_url';
import {RemoteTraceUrlResolver} from './remote_trace_url_resolver';

/**
 * Resolver that parses direct trace_url parameters from the URL.
 */
export class TraceParamUrlResolver implements RemoteTraceUrlResolver {
  async resolve(
    urlParser: AppUrlParser,
  ): Promise<RemoteTraceUrl[] | undefined> {
    const traceUrl = urlParser.getTraceUrl();
    if (!traceUrl) {
      return undefined;
    }
    return [
      {
        url: traceUrl,
        name: traceUrl.split('/').pop() || 'winscope_trace.zip',
      },
    ];
  }
}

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

import {RequestData} from '@cross_tool/g3_proxy';

export class AppUrlParser {
  private readonly searchParams: URLSearchParams;

  constructor(search: string) {
    this.searchParams = new URLSearchParams(search);
  }

  getTraceUrl(): string | undefined {
    return this.searchParams.get('trace_url') ?? undefined;
  }

  getTraceProcessorUrl(): string | undefined {
    return this.searchParams.get('trace_processor_url') ?? undefined;
  }

  getReportedParentOrigin(): string | undefined {
    return this.searchParams.get('parentOrigin') ?? undefined;
  }

  getProxyRequest(): RequestData | undefined {
    const request = this.searchParams.get('request');
    if (request == null) {
      return undefined;
    }
    try {
      const binaryString = atob(request);
      const bytes = Uint8Array.from(binaryString, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes)) as RequestData;
    } catch {
      return undefined;
    }
  }
}

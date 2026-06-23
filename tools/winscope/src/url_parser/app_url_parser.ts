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

import {base64Decode} from '@common/string_helpers';

import {RequestData} from './url_request_data';

/**
 * A class to parse the URL of the Winscope app and extract URL parameters.
 */
export class AppUrlParser {
  private readonly searchParams: URLSearchParams;

  constructor(search: string) {
    this.searchParams = new URLSearchParams(search);
  }

  getTraceUrl(): string|undefined {
    return this.searchParams.get('trace_url') ?? undefined;
  }

  getTraceProcessorUrl(): string|undefined {
    return this.searchParams.get('trace_processor_url') ?? undefined;
  }

  getReportedParentOrigin(): string|undefined {
    return this.searchParams.get('parentOrigin') ?? undefined;
  }

  getSource(): string|undefined {
    return this.searchParams.get('source') ?? undefined;
  }

  getSourceType(): string|undefined {
    return this.searchParams.get('sourceType') ?? undefined;
  }

  getIssueId(): string|undefined {
    return this.searchParams.get('issue') ?? undefined;
  }

  getAttachmentIds(): string[]|undefined {
    const attachments = this.searchParams.get('attachments');
    return attachments ? attachments.split(',') : undefined;
  }

  async getEncodedRequestData(): Promise<RequestData|undefined> {
    const request = this.searchParams.get('request');
    if (request == null) {
      return undefined;
    }
    try {
      const encoding = this.searchParams.get('encoding');
      if (encoding === 'gzip') {
        const compressedBytes = base64Decode(request);
        const stream = new Blob([compressedBytes as unknown as BlobPart])
                           .stream()
                           .pipeThrough(new DecompressionStream('gzip'));
        return new Response(stream)
            .text()
            .then((jsonText) => {
              return JSON.parse(jsonText) as RequestData;
            })
            .catch(() => undefined);
      } else {
        const bytes = base64Decode(request);
        const jsonText = new TextDecoder().decode(bytes);
        return JSON.parse(jsonText) as RequestData;
      }
    } catch {
      return undefined;
    }
  }
}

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

import {AppUrlParser} from './app_url_parser';

describe('AppUrlParser', () => {
  it('extracts trace_url correctly', () => {
    const parser = new AppUrlParser('?trace_url=http://localhost/trace.zip');
    expect(parser.getTraceUrl()).toEqual('http://localhost/trace.zip');
  });

  it('returns undefined if trace_url is missing', () => {
    const parser = new AppUrlParser('?other_param=value');
    expect(parser.getTraceUrl()).toBeUndefined();
  });

  it('returns undefined if search string is empty', () => {
    const parser = new AppUrlParser('');
    expect(parser.getTraceUrl()).toBeUndefined();
  });

  it('extracts parentOrigin correctly', () => {
    const parser = new AppUrlParser(
      '?parentOrigin=https://winscope.android.com',
    );
    expect(parser.getReportedParentOrigin()).toEqual(
      'https://winscope.android.com',
    );
  });

  it('extracts request correctly', async () => {
    const requestObj = {artifacts: [{name: 'art', invocationId: '123'}]};
    const base64Request = btoa(JSON.stringify(requestObj));
    const parser = new AppUrlParser(
      `?request=${encodeURIComponent(base64Request)}`,
    );
    expect(await parser.getEncodedRequestData()).toEqual(requestObj);
  });

  it('returns undefined for invalid base64 request', async () => {
    const parser = new AppUrlParser('?request=invalid-base-64');
    expect(await parser.getEncodedRequestData()).toBeUndefined();
  });

  it('extracts request correctly with Unicode/non-ASCII characters', async () => {
    const requestObj = {
      artifacts: [],
      searchQueries: ['🚀 winscope 🌟'],
      bookmarks: ['🔖 timestamp 🎛️'],
    };
    const jsonString = JSON.stringify(requestObj);
    const bytes = new TextEncoder().encode(jsonString);
    const binString = Array.from(bytes, (byte) =>
      String.fromCharCode(byte),
    ).join('');
    const base64Request = btoa(binString);
    const parser = new AppUrlParser(
      `?request=${encodeURIComponent(base64Request)}`,
    );
    expect(await parser.getEncodedRequestData()).toEqual(requestObj);
  });

  it('extracts trace_processor_url correctly', () => {
    const parser = new AppUrlParser(
      '?trace_processor_url=http://localhost:9001',
    );
    expect(parser.getTraceProcessorUrl()).toEqual('http://localhost:9001');
  });

  it('returns undefined if trace_processor_url is missing', () => {
    const parser = new AppUrlParser('?other_param=value');
    expect(parser.getTraceProcessorUrl()).toBeUndefined();
  });

  it('extracts issue and attachments correctly', () => {
    const parser = new AppUrlParser('?issue=12345&attachments=111,222');
    expect(parser.getIssueId()).toEqual('12345');
    expect(parser.getAttachmentIds()).toEqual(['111', '222']);
  });

  it('returns undefined if issue or attachments are missing', () => {
    const parser = new AppUrlParser('?other=value');
    expect(parser.getIssueId()).toBeUndefined();
    expect(parser.getAttachmentIds()).toBeUndefined();
  });

  it('extracts sourceType correctly', () => {
    const parser = new AppUrlParser('?sourceType=issue_tracker');
    expect(parser.getSourceType()).toEqual('issue_tracker');
  });

  it('returns undefined if sourceType is missing', () => {
    const parser = new AppUrlParser('?other=value');
    expect(parser.getSourceType()).toBeUndefined();
  });

  it('extracts source correctly', () => {
    const parser = new AppUrlParser('?source=g3');
    expect(parser.getSource()).toEqual('g3');

    const parserEmpty = new AppUrlParser('?other=value');
    expect(parserEmpty.getSource()).toBeUndefined();
  });

  it('extracts request correctly with gzip encoding', async () => {
    const requestObj = {
      artifacts: [{name: 'artGzip', invocationId: '456'}],
    };
    const jsonString = JSON.stringify(requestObj);
    const bytes = new TextEncoder().encode(jsonString);
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream('gzip'));
    const compressedBytes = await new Response(stream).arrayBuffer();
    const binString = Array.from(new Uint8Array(compressedBytes), (byte) =>
      String.fromCharCode(byte),
    ).join('');
    const base64Request = btoa(binString);

    const parser = new AppUrlParser(
      `?request=${encodeURIComponent(base64Request)}&encoding=gzip`,
    );
    expect(await parser.getEncodedRequestData()).toEqual(requestObj);
  });

  it('returns undefined for invalid gzip request', async () => {
    const binString = Array.from(new Uint8Array([1, 2, 3]), (byte) =>
      String.fromCharCode(byte),
    ).join('');
    const base64Request = btoa(binString);
    const parser = new AppUrlParser(
      `?request=${encodeURIComponent(base64Request)}&encoding=gzip`,
    );
    expect(await parser.getEncodedRequestData()).toBeUndefined();
  });
});

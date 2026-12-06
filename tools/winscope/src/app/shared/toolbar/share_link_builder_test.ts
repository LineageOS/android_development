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

import {RemoteArtifactSourceType} from '@compat/remote_artifact';
import {TraceType} from '@trace_api/trace_type';
import {RequestData} from '@url_parser/url_request_data';

import {ShareLinkBuilder} from './share_link_builder';

describe('ShareLinkBuilder', () => {
  const mockRequest = {
    artifacts: [{name: 'art', invocationId: '123'}],
    openedWithArtifacts: true,
  };

  it('canShareLink behaves correctly', () => {
    expect(new ShareLinkBuilder(mockRequest).canShareLink()).toBe(true);
    expect(new ShareLinkBuilder(undefined).canShareLink()).toBe(false);
    expect(new ShareLinkBuilder(undefined, '1', ['2'], RemoteArtifactSourceType.ISSUE_TRACKER).canShareLink()).toBe(true);
  });

  it('buildShareLink returns empty string if no options selected', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    expect(builder.buildShareLink([], undefined, undefined, [], [])).toEqual('');
  });

  it('buildShareLink returns empty string if cannot share', () => {
    const builder = new ShareLinkBuilder(undefined);
    expect(builder.buildShareLink(['location'], undefined, undefined, [], [])).toEqual('');
  });

  it('buildShareLink generates share link with selected options', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    const shareUrl = builder.buildShareLink(
      ['location', 'searchQueries', 'bookmarks'],
      '1000',
      TraceType.SURFACE_FLINGER,
      ['query1'],
      ['2000'],
    );

    const requestParam = new URL(shareUrl).searchParams.get('request')!;
    const parsedRequest = JSON.parse(atob(requestParam)) as RequestData;

    expect(parsedRequest.artifacts).toEqual(mockRequest.artifacts);
    expect(parsedRequest.timestamp).toEqual('1000');
    expect(parsedRequest.traceType).toEqual(TraceType.SURFACE_FLINGER);
    expect(parsedRequest.searchQueries).toEqual(['query1']);
    expect(parsedRequest.bookmarks).toEqual(['2000']);
  });

  it('handles issue tracker params correctly', () => {
    const b = new ShareLinkBuilder(
      undefined,
      '12345',
      ['111', '222'],
      RemoteArtifactSourceType.ISSUE_TRACKER
    );
    const shareUrl = b.buildShareLink(['location'], undefined, undefined, [], []);
    const params = new URL(shareUrl).searchParams;
    expect(params.get('issue')).toEqual('12345');
    expect(params.get('attachments')).toEqual('111,222');
    expect(params.get('sourceType')).toEqual(RemoteArtifactSourceType.ISSUE_TRACKER);
    expect(params.get('request')).toBeNull(); // No request payload
  });

  it('buildShareLink maps testMode correctly', () => {
    const builder = new ShareLinkBuilder({ artifacts: [], openedWithArtifacts: true, testMode: true });
    const shareUrl = builder.buildShareLink(['location'], undefined, undefined, [], []);
    const requestStr = new URL(shareUrl).searchParams.get('request')!;
    const parsedRequest = JSON.parse(atob(requestStr)) as RequestData;
    expect(parsedRequest.testMode).toBeTrue();
  });

  it('buildShareLink omits searchQueries when empty despite being in selectedOptions', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    const shareUrl = builder.buildShareLink(['searchQueries'], undefined, undefined, [], []);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.searchQueries).toBeUndefined();
  });

  it('buildShareLink omits searchQueries when not in selectedOptions despite being provided', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    const shareUrl = builder.buildShareLink(['location'], undefined, undefined, ['query'], []);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.searchQueries).toBeUndefined();
  });

  it('buildShareLink omits bookmarks when empty despite being in selectedOptions', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    const shareUrl = builder.buildShareLink(['bookmarks'], undefined, undefined, [], []);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.bookmarks).toBeUndefined();
  });

  it('buildShareLink omits bookmarks when not in selectedOptions despite being provided', () => {
    const builder = new ShareLinkBuilder(mockRequest);
    const shareUrl = builder.buildShareLink(['location'], undefined, undefined, [], ['bookmark1']);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.bookmarks).toBeUndefined();
  });

  it('buildShareLink includes request payload if only searchQueries is present', () => {
    const builder = new ShareLinkBuilder({ artifacts: [] });
    const shareUrl = builder.buildShareLink(['searchQueries'], undefined, undefined, ['query'], []);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.searchQueries).toEqual(['query']);
  });

  it('buildShareLink includes request payload if only bookmarks is present', () => {
    const builder = new ShareLinkBuilder({ artifacts: [] });
    const shareUrl = builder.buildShareLink(['bookmarks'], undefined, undefined, [], ['bookmark']);
    const parsedRequest = JSON.parse(atob(new URL(shareUrl).searchParams.get('request')!)) as RequestData;
    expect(parsedRequest.bookmarks).toEqual(['bookmark']);
  });

  it('buildShareLink omits request payload entirely if no valid data is present', () => {
    const builder = new ShareLinkBuilder(
      { artifacts: [] },
      '12345',
      ['111'],
      RemoteArtifactSourceType.ISSUE_TRACKER
    );
    const shareUrl = builder.buildShareLink(['location'], undefined, undefined, [], []);
    const params = new URL(shareUrl).searchParams;
    expect(params.get('request')).toBeNull();
  });
});

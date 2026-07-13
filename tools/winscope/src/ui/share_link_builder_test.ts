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

import {ShareLinkBuilder} from './share_link_builder';

describe('ShareLinkBuilder', () => {
  const origin = getRootUrl();
  const mockRequest = {
    artifacts: [{name: 'art', invocationId: '123'}],
    openedWithArtifacts: true,
  };

  it('canShareLink returns true if request has openedWithArtifacts = true',
     () => {
       const builder = new ShareLinkBuilder(mockRequest);
       expect(builder.canShareLink()).toBe(true);
     });

  it('canShareLink returns false if request openedWithArtifacts is false',
     () => {
       const requestNoArtifacts = {artifacts: [], openedWithArtifacts: false};
       const builder = new ShareLinkBuilder(
           requestNoArtifacts,
       );
       expect(builder.canShareLink()).toBe(false);
     });

  it('buildShareLink returns empty string if no artifacts to share',
     () => {
       const builder = new ShareLinkBuilder({artifacts: []});
       expect(builder.buildShareLink([], undefined, undefined, [], []))
           .toEqual('');
       expect(builder.buildShareLink(['location'], '1000', TraceType.SURFACE_FLINGER, [], []))
           .toEqual('');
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

    expect(shareUrl.startsWith(origin + '?request=')).toBe(true);
    const requestParam =
        assertDefined(new URL(shareUrl).searchParams.get('request'));
    const parsedRequest = JSON.parse(atob(requestParam)) as RequestData;

    expect(parsedRequest.artifacts).toEqual(mockRequest.artifacts);
    expect(parsedRequest.openedWithArtifacts).toEqual(true);
    expect(parsedRequest.timestamp).toEqual('1000');
    expect(parsedRequest.traceType).toEqual(TraceType.SURFACE_FLINGER);
    expect(parsedRequest.searchQueries).toEqual(['query1']);
    expect(parsedRequest.bookmarks).toEqual(['2000']);
  });

  it('buildShareLink safely handles Unicode and non-ASCII characters in search queries and bookmarks',
     () => {
       const builder = new ShareLinkBuilder(mockRequest);
       const unicodeQuery = '🚀 winscope 🌟';
       const unicodeBookmark = '🔖 timestamp 🎛️';
       const shareUrl = builder.buildShareLink(
           ['searchQueries', 'bookmarks'],
           undefined,
           undefined,
           [unicodeQuery],
           [unicodeBookmark],
       );

       expect(shareUrl.startsWith(origin + '?request=')).toBe(true);
       const requestParam =
           assertDefined(new URL(shareUrl).searchParams.get('request'));
       const binString = atob(requestParam);
       const bytes = Uint8Array.from(binString, (char) => {
         return assertDefined(char.codePointAt(0));
       });
       const parsedRequest = JSON.parse(
                                 new TextDecoder().decode(bytes),
                                 ) as RequestData;

       expect(parsedRequest.searchQueries).toEqual([unicodeQuery]);
       expect(parsedRequest.bookmarks).toEqual([unicodeBookmark]);
     });



  it('canShareLink returns true if issue tracker parameters are present',
     () => {
       const builder = new ShareLinkBuilder(
           undefined,
           '12345',
           ['111', '222'],
           RemoteArtifactSourceType.ISSUE_TRACKER,
       );
       expect(builder.canShareLink()).toBe(true);
     });

  it('buildShareLink generates share link preserving issue tracker parameters',
     () => {
       const builder = new ShareLinkBuilder(
           undefined,
           '12345',
           ['111', '222'],
           RemoteArtifactSourceType.ISSUE_TRACKER,
       );
       const shareUrl = builder.buildShareLink(
           ['location'],
           '1000',
           TraceType.SURFACE_FLINGER,
           [],
           [],
       );

       const url = new URL(shareUrl);
       expect(url.searchParams.get('issue')).toEqual('12345');
       expect(url.searchParams.get('attachments')).toEqual('111,222');
       expect(url.searchParams.get('sourceType'))
           .toEqual(RemoteArtifactSourceType.ISSUE_TRACKER);

       const requestParam = assertDefined(url.searchParams.get('request'));
       const parsedRequest = JSON.parse(atob(requestParam)) as RequestData;

       expect(parsedRequest.artifacts).toEqual([]);
       expect(parsedRequest.timestamp).toEqual('1000');
       expect(parsedRequest.traceType).toEqual(TraceType.SURFACE_FLINGER);
     });
});

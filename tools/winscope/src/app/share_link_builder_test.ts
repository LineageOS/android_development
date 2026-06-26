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
  const allowedParent = 'https://winscope.android.com';
  const mockRequest = {
    artifacts: [{name: 'art', invocationId: '123'}],
    openedWithArtifacts: true,
  };

  it('canShareLink returns true if in proxy frame and request has openedWithArtifacts = true',
     () => {
       const builder = new ShareLinkBuilder(mockRequest, allowedParent, true);
       expect(builder.canShareLink()).toBe(true);
     });

  it('canShareLink returns false if in proxy frame but request openedWithArtifacts is false',
     () => {
       const requestNoArtifacts = {artifacts: [], openedWithArtifacts: false};
       const builder = new ShareLinkBuilder(
           requestNoArtifacts,
           allowedParent,
           true,
       );
       expect(builder.canShareLink()).toBe(false);
     });

  it('buildShareLink returns empty string if no options selected and no artifacts to share',
     () => {
       const builder =
           new ShareLinkBuilder({artifacts: []}, allowedParent, true);
       expect(builder.buildShareLink([], undefined, undefined, [], []))
           .toEqual(
               '',
           );
     });

  it('buildShareLink generates share link with selected options', () => {
    const builder = new ShareLinkBuilder(mockRequest, allowedParent, true);
    const shareUrl = builder.buildShareLink(
        ['location', 'searchQueries', 'bookmarks'],
        '1000',
        TraceType.SURFACE_FLINGER,
        ['query1'],
        ['2000'],
    );

    expect(shareUrl.startsWith(allowedParent + '?request=')).toBe(true);
    const requestParam = new URL(shareUrl).searchParams.get('request')!;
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
       const builder = new ShareLinkBuilder(mockRequest, allowedParent, true);
       const unicodeQuery = '🚀 winscope 🌟';
       const unicodeBookmark = '🔖 timestamp 🎛️';
       const shareUrl = builder.buildShareLink(
           ['searchQueries', 'bookmarks'],
           undefined,
           undefined,
           [unicodeQuery],
           [unicodeBookmark],
       );

       expect(shareUrl.startsWith(allowedParent + '?request=')).toBe(true);
       const requestParam = new URL(shareUrl).searchParams.get('request')!;
       const binString = atob(requestParam);
       const bytes = Uint8Array.from(binString, (char) => char.codePointAt(0)!);
       const parsedRequest = JSON.parse(
                                 new TextDecoder().decode(bytes),
                                 ) as RequestData;

       expect(parsedRequest.searchQueries).toEqual([unicodeQuery]);
       expect(parsedRequest.bookmarks).toEqual([unicodeBookmark]);
     });

  it('buildShareLink falls back to root URL if parent origin is not allowed/proxy frame is not verified',
     () => {
       const builder = new ShareLinkBuilder(mockRequest, allowedParent, false);
       const shareUrl = builder.buildShareLink(
           ['location'],
           '1000',
           TraceType.SURFACE_FLINGER,
           [],
           [],
       );
       expect(shareUrl.startsWith(allowedParent)).toBe(false);
     });

  it('canShareLink returns true if in proxy frame and issue tracker parameters are present',
     () => {
       const builder = new ShareLinkBuilder(
           undefined,
           allowedParent,
           true,
           '12345',
           ['111', '222'],
           RemoteArtifactSourceType.ISSUE_TRACKER,
       );
       expect(builder.canShareLink()).toBe(true);
     });

  it('buildShareLink generates share link with issue tracker artifacts', () => {
    const builder = new ShareLinkBuilder(
        undefined,
        allowedParent,
        true,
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

    expect(shareUrl.startsWith(allowedParent + '?request=')).toBe(true);
    const requestParam = new URL(shareUrl).searchParams.get('request')!;
    const parsedRequest = JSON.parse(atob(requestParam)) as RequestData;

    expect(parsedRequest.artifacts).toEqual([
      {
        name: 'attachment_111',
        source: {
          type: RemoteArtifactSourceType.ISSUE_TRACKER,
          issueId: '12345',
          attachmentId: '111',
        },
      },
      {
        name: 'attachment_222',
        source: {
          type: RemoteArtifactSourceType.ISSUE_TRACKER,
          issueId: '12345',
          attachmentId: '222',
        },
      },
    ]);
    expect(parsedRequest.openedWithArtifacts).toBeUndefined();
    expect(parsedRequest.timestamp).toEqual('1000');
    expect(parsedRequest.traceType).toEqual(TraceType.SURFACE_FLINGER);
  });
});

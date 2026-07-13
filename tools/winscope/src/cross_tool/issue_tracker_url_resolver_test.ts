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
import {IssueTrackerArtifactFetcher} from '@compat/remote_artifact_fetcher';
import {AppUrlParser} from '@url_parser/app_url_parser';

import {IssueTrackerUrlResolver} from './issue_tracker_url_resolver';

describe('IssueTrackerUrlResolver', () => {
  const validUrlPrefix =
      `?sourceType=${RemoteArtifactSourceType.ISSUE_TRACKER}`;
  const downloadUrl = 'https://issuetracker.com/dl/111';

  let mockShowPopupBlockedDialog: jasmine.Spy<() => Promise<boolean>>;
  let resolver: IssueTrackerUrlResolver;

  beforeEach(() => {
    mockShowPopupBlockedDialog = jasmine.createSpy('showPopupBlockedDialog');
    resolver = new IssueTrackerUrlResolver(mockShowPopupBlockedDialog);
  });

  it('returns undefined if issue id or attachments are missing', async () => {
    const parser = new AppUrlParser('?sourceType=other');
    const result = await resolver.resolve(parser);
    expect(result).toBeUndefined();
  });

  it('resolves if issue and attachments are present', async () => {
    spyOn(IssueTrackerArtifactFetcher.prototype, 'resolve')
        .and.returnValue(
            Promise.resolve({url: downloadUrl, name: 'test_file.pb'}));

    const parser = new AppUrlParser(makeValidUrl('12345', ['111']));
    const result = await resolver.resolve(parser);

    expect(result).toEqual([
      {url: downloadUrl, name: 'test_file.pb'},
    ]);
  });

  it('returns undefined (falls back) if issue tracker fetcher fails',
     async () => {
       spyOn(IssueTrackerArtifactFetcher.prototype, 'resolve')
           .and.rejectWith(new Error('Fetch failed'));

       const parser = new AppUrlParser(makeValidUrl('12345', ['111']));
       const result = await resolver.resolve(parser);

       expect(result).toBeUndefined();
     });

  it('opens popup blocked dialog on popup_failed_to_open error and retries on Retry click',
     async () => {
       const resolveSpy =
           spyOn(IssueTrackerArtifactFetcher.prototype, 'resolve');
       resolveSpy.and.returnValues(
           Promise.reject(new Error('popup_failed_to_open')),
           Promise.resolve({url: downloadUrl, name: 'test_file.pb'}),
       );

       mockShowPopupBlockedDialog.and.returnValue(Promise.resolve(true));

       const parser = new AppUrlParser(makeValidUrl('12345', ['111']));
       const result = await resolver.resolve(parser);

       expect(mockShowPopupBlockedDialog).toHaveBeenCalled();
       expect(resolveSpy.calls.first().args).toEqual(['12345', '111', false]);
       expect(resolveSpy.calls.mostRecent().args).toEqual([
         '12345', '111', true
       ]);
       expect(result).toEqual([{url: downloadUrl, name: 'test_file.pb'}]);
     });

  it('opens popup blocked dialog on popup_failed_to_open error and returns undefined on Cancel click',
     async () => {
       spyOn(IssueTrackerArtifactFetcher.prototype, 'resolve')
           .and.rejectWith(new Error('popup_failed_to_open'));

       mockShowPopupBlockedDialog.and.returnValue(Promise.resolve(false));

       const parser = new AppUrlParser(makeValidUrl('12345', ['111']));
       const result = await resolver.resolve(parser);

       expect(mockShowPopupBlockedDialog).toHaveBeenCalled();
       expect(result).toBeUndefined();
     });

  function makeValidUrl(issue: string, attachments: string[]) {
    return `${validUrlPrefix}&issue=${issue}&attachments=${
        attachments.join(',')}`;
  }
});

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

import {originAllowList} from '@cross_tool/origin_allow_list';

import {RemoteTraceLoader} from './remote_trace_loader';

describe('RemoteTraceLoader', () => {
  let loader: RemoteTraceLoader;

  beforeEach(() => {
    loader = new RemoteTraceLoader();
  });

  it('fetches and loads trace from trace_url if requested from local origin',
     async () => {
       const mockResponse = new Response(
           new Blob([''], {type: 'application/zip'}),
           {
             status: 200,
             headers: {'Content-Type': 'application/zip'},
           },
       );
       spyOn(window, 'fetch').and.resolveTo(mockResponse);

       const file = await loader.fetchTrace('http://localhost/trace.zip');

       expect(window.fetch).toHaveBeenCalledWith('http://localhost/trace.zip');
       expect(file).toEqual(jasmine.any(File));
       expect(file?.name).toEqual('trace.zip');
     });

  it('fetches and loads trace from trace_url if requested from allowlisted origin',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(true);
       const mockResponse = new Response(
           new Blob([''], {type: 'application/zip'}),
           {
             status: 200,
             headers: {'Content-Type': 'application/zip'},
           },
       );
       spyOn(window, 'fetch').and.resolveTo(mockResponse);

       const file = await loader.fetchTrace('https://android.com/trace.zip');

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'https://android.com',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(window.fetch)
           .toHaveBeenCalledWith(
               'https://android.com/trace.zip',
           );
       expect(file).toEqual(jasmine.any(File));
       expect(file?.name).toEqual('trace.zip');
     });

  it('fetches and loads trace from trace_url if requested with custom filename',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(true);
       const mockResponse = new Response(
           new Blob([''], {type: 'application/zip'}),
           {
             status: 200,
             headers: {'Content-Type': 'application/zip'},
           },
       );
       spyOn(window, 'fetch').and.resolveTo(mockResponse);

       const file = await loader.fetchTrace(
           'https://android.com/trace.zip',
           'custom_name.zip',
       );

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'https://android.com',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(file?.name).toEqual('custom_name.zip');
     });

  it('fetches and loads trace from a blob URL from extension origin and strips image/png type',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(true);
       const mockResponse = new Response(new Blob([''], {type: 'image/png'}), {
         status: 200,
         headers: {'Content-Type': 'image/png'},
       });
       spyOn(window, 'fetch').and.resolveTo(mockResponse);

       const file = await loader.fetchTrace(
           'blob:chrome-extension://mbbaofdfoekifkfpgehgffcpagbbjkmj/uuid-1234',
           'extension_trace.zip',
       );

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'chrome-extension://mbbaofdfoekifkfpgehgffcpagbbjkmj',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(file?.name).toEqual('extension_trace.zip');
       expect(file?.type).toEqual('');
     });

  it('does not fetch trace if trace_url is from an unauthorized origin',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(false);
       spyOn(window, 'fetch').and.resolveTo(new Response(null, {status: 200}));

       const file =
           await loader.fetchTrace('http://unauthorized.com/trace.zip');

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'http://unauthorized.com',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(window.fetch).not.toHaveBeenCalled();
       expect(file).toBeUndefined();
     });
});

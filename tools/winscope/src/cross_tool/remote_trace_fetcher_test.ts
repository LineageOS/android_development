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

import {originAllowList} from './origin_allow_list';
import {fetchRemoteTraces} from './remote_trace_fetcher';

describe('remote_trace_fetcher', () => {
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

       const files =
           await fetchRemoteTraces([{url: 'http://localhost/trace.zip'}]);

       expect(window.fetch).toHaveBeenCalledWith('http://localhost/trace.zip');
       expect(files.length).toEqual(1);
       expect(files[0]).toEqual(jasmine.any(File));
       expect(files[0]?.name).toEqual('trace.zip');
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

       const files = await fetchRemoteTraces(
           [{url: 'https://ui.perfetto.dev/trace.zip'}]);

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'https://ui.perfetto.dev',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(window.fetch)
           .toHaveBeenCalledWith(
               'https://ui.perfetto.dev/trace.zip',
           );
       expect(files[0]).toEqual(jasmine.any(File));
       expect(files[0]?.name).toEqual('trace.zip');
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

       const files = await fetchRemoteTraces([{
         url: 'https://ui.perfetto.dev/trace.zip',
         name: 'custom_name.zip',
       }]);

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'https://ui.perfetto.dev',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(files[0]?.name).toEqual('custom_name.zip');
     });

  it('fetches and loads trace from trace_url prioritizing filename from query parameter',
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

       const files = await fetchRemoteTraces([{
         url: 'https://ui.perfetto.dev/trace.zip?filename=query_name.pb',
         name: 'custom_name.zip',
       }]);

       expect(files[0]?.name).toEqual('query_name.pb');
     });

  it('fetches and loads trace from a blob URL prioritizing filename from query parameter',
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

       const files = await fetchRemoteTraces([{
         url: 'blob:https://ui.perfetto.dev/uuid-123?filename=inner_query_name.pb',
         name: 'custom_name.zip',
       }]);

       expect(files[0]?.name).toEqual('inner_query_name.pb');
     });

  it('fetches and loads trace from a blob URL from extension origin and strips image/png type',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(true);
       const mockResponse = new Response(new Blob([''], {type: 'image/png'}), {
         status: 200,
         headers: {'Content-Type': 'image/png'},
       });
       spyOn(window, 'fetch').and.resolveTo(mockResponse);

       const files = await fetchRemoteTraces([{
         url:
             'blob:chrome-extension://mbbaofdfoekifkfpgehgffcpagbbjkmj/uuid-1234',
         name: 'extension_trace.zip',
       }]);

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'chrome-extension://mbbaofdfoekifkfpgehgffcpagbbjkmj',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(files[0]?.name).toEqual('extension_trace.zip');
       expect(files[0]?.type).toEqual('');
     });

  it('does not fetch trace if trace_url is from an unauthorized origin',
     async () => {
       spyOn(originAllowList, 'isAllowed').and.returnValue(false);
       spyOn(window, 'fetch').and.resolveTo(new Response(null, {status: 200}));

       const files = await fetchRemoteTraces(
           [{url: 'http://unauthorized.com/trace.zip'}]);

       expect(originAllowList.isAllowed)
           .toHaveBeenCalledWith(
               'http://unauthorized.com',
               undefined,
               {allowLocalhost: true, allowExtension: true},
           );
       expect(window.fetch).not.toHaveBeenCalled();
       expect(files.length).toEqual(0);
     });

  it('fetches multiple traces', async () => {
    spyOn(originAllowList, 'isAllowed').and.returnValue(true);
    spyOn(window, 'fetch').and.callFake((url) => {
      return Promise.resolve(new Response(
          new Blob([''], {type: 'application/zip'}),
          {
            status: 200,
            headers: {'Content-Type': 'application/zip'},
          },
          ));
    });

    const files = await fetchRemoteTraces([
      {url: 'http://localhost/trace1.zip'},
      {url: 'http://localhost/trace2.zip'},
    ]);

    expect(window.fetch).toHaveBeenCalledWith('http://localhost/trace1.zip');
    expect(window.fetch).toHaveBeenCalledWith('http://localhost/trace2.zip');
    expect(files.length).toEqual(2);
    expect(files[0]).toEqual(jasmine.any(File));
    expect(files[0]?.name).toEqual('trace1.zip');
    expect(files[1]).toEqual(jasmine.any(File));
    expect(files[1]?.name).toEqual('trace2.zip');
  });
});

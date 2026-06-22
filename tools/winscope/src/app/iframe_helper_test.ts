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

import {isInsideWinscopeProxyFrame} from './iframe_helper';

describe('IframeHelper', () => {
  const allowedParent = 'https://abc.proxy.googlers.com';

  it('isInsideWinscopeProxyFrame returns false if reportedParentOrigin is undefined',
     () => {
       expect(isInsideWinscopeProxyFrame(undefined)).toBe(false);
     });

  it('isInsideWinscopeProxyFrame returns false if parent origin is not supported/allowed',
     () => {
       expect(isInsideWinscopeProxyFrame('https://unsupported.com'))
           .toBe(false);
     });

  it('isInsideWinscopeProxyFrame returns false if not embedded in iframe',
     () => {
       const mockWindow = {} as Window;
       expect(
           isInsideWinscopeProxyFrame(allowedParent, mockWindow, mockWindow),
           )
           .toBe(false);
     });

  it('isInsideWinscopeProxyFrame returns true if embedded in allowed iframe',
     () => {
       const mockSelf = {} as Window;
       const mockTop = {} as Window;
       expect(isInsideWinscopeProxyFrame(allowedParent, mockSelf, mockTop))
           .toBe(
               true,
           );
     });

  it('isInsideWinscopeProxyFrame returns true if cross-origin check throws exception',
     () => {
       const mockSelf = {} as Window;
       const throwingGetWindowTop = () => {
         throw new Error('Cross-origin access denied');
       };

       expect(
           isInsideWinscopeProxyFrame(
               allowedParent,
               mockSelf,
               undefined,
               throwingGetWindowTop,
               ),
           )
           .toBe(true);
     });
});

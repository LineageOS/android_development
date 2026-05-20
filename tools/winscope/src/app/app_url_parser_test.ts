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

  it('returns null if trace_url is missing', () => {
    const parser = new AppUrlParser('?other_param=value');
    expect(parser.getTraceUrl()).toBeNull();
  });

  it('returns null if search string is empty', () => {
    const parser = new AppUrlParser('');
    expect(parser.getTraceUrl()).toBeNull();
  });
});

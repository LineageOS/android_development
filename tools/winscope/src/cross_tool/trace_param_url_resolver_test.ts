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

import {AppUrlParser} from '@url_parser/app_url_parser';

import {TraceParamUrlResolver} from './trace_param_url_resolver';

describe('TraceParamUrlResolver', () => {
  let resolver: TraceParamUrlResolver;

  beforeEach(() => {
    resolver = new TraceParamUrlResolver();
  });

  it('returns undefined if trace_url param is missing/null', async () => {
    const traces = await resolver.resolve(new AppUrlParser(''));
    expect(traces).toBeUndefined();
  });

  it('successfully resolves trace_url param', async () => {
    const parser = new AppUrlParser(`?trace_url=https://dl.com/trace.zip`);
    const traces = await resolver.resolve(parser);

    expect(traces).toEqual([
      {url: 'https://dl.com/trace.zip', name: 'trace.zip'},
    ]);
  });

  it('uses fallback name if trace_url param has no filename', async () => {
    const parser = new AppUrlParser(`?trace_url=https://dl.com/`);
    const traces = await resolver.resolve(parser);

    expect(traces).toEqual([
      {url: 'https://dl.com/', name: 'winscope_trace.zip'},
    ]);
  });
});

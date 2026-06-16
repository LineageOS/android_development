/*
 * Copyright (C) 2024 The Android Open Source Project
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
import {makeRealTimestamp, timestampEqualityTester,} from '@common/time/testing/test_helpers';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {CoarseVersion} from '@trace_api/coarse_version';
import {Parser} from '@trace_api/parser';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';

describe('PerfettoParserInputMethodClients', () => {
  let parser: Parser<HierarchyTreeNode>;

  beforeAll(async () => {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    jasmine.addCustomEqualityTester(timestampEqualityTester);
    parser = (await getPerfettoParser(
                  TraceType.INPUT_METHOD_CLIENTS,
                  'traces/perfetto/ime.perfetto-trace',
                  ))
                 .parser;
  });

  it('has expected trace type', () => {
    expect(parser.getTraceType()).toEqual(TraceType.INPUT_METHOD_CLIENTS);
  });

  it('has expected coarse version', () => {
    expect(parser.getCoarseVersion()).toEqual(CoarseVersion.LATEST);
  });

  it('provides timestamps', () => {
    const timestamps = parser.getTimestamps();
    expect(timestamps.length).toBe(56);
    const expected = [
      makeRealTimestamp(1714659585862265133n),
      makeRealTimestamp(1714659585890068600n),
      makeRealTimestamp(1714659587314072751n),
    ];
    expect(timestamps.slice(0, 3)).toEqual(expected);
  });

  it('retrieves trace entry', async () => {
    const entry = await parser.getEntry(1);
    expect(entry).toBeInstanceOf(HierarchyTreeNode);
    expect(entry.id).toBe('InputMethodClientsTraceProto entry');
  });

  it('translates intdefs', async () => {
    const entry = await parser.getEntry(7);
    const client = assertDefined(entry.getChildByName('client'));
    const properties = await client.getAllProperties();
    const intdefProperty = assertDefined(
        properties?.getChildByName('viewRootImpl')
            ?.getChildByName('windowAttributes')
            ?.getChildByName('type'),
    );
    expect(intdefProperty.formattedValue()).toBe('TYPE_BASE_APPLICATION');
  });
});

/*
 * Copyright (C) 2025 The Android Open Source Project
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
import {
  makeRealTimestamp,
  timestampEqualityTester,
} from '@common/time/testing/test_helpers';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {
  DEFAULT_PROPERTY_FORMATTER,
  TIMESTAMP_NODE_FORMATTER,
} from '@trace/formatters';
import {CoarseVersion} from '@trace_api/coarse_version';
import {TraceType} from '@trace_api/trace_type';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertySource} from '@tree_node/property_tree_node';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';

import {ParserCujs} from './parser_cujs';

describe('ParserCujs', () => {
  let parser: ParserCujs;

  beforeAll(async () => {
    jasmine.addCustomEqualityTester(timestampEqualityTester);
    parser = (
      await getPerfettoParser(
        TraceType.CUJS,
        'traces/perfetto/cujs.perfetto-trace',
      )
    ).parser as ParserCujs;
  });

  it('has expected trace type', () => {
    expect(parser.getTraceType()).toEqual(TraceType.CUJS);
  });

  it('has expected coarse version', () => {
    expect(parser.getCoarseVersion()).toEqual(CoarseVersion.LATEST);
  });

  it('has expected descriptors', () => {
    expect(parser.getDescriptors()).toEqual(['cujs.perfetto-trace']);
  });

  it('provides timestamps', () => {
    const expected = [
      makeRealTimestamp(1754580961363780030n),
      makeRealTimestamp(1754580962747188031n),
      makeRealTimestamp(1754580962769690133n),
    ];
    expect(parser.getTimestamps()).toEqual(expected);
  });

  it('contains parsed CUJ events', async () => {
    const entries = await parser.getAllEntries();

    const expected = new PropertyTreeBuilder()
      .setRootId('CujTrace')
      .setName('cuj')
      .setIsRoot(true)
      .setChildren([
        {
          name: 'cujType',
          value: 'LAUNCHER_APP_CLOSE_TO_HOME',
          formatter: DEFAULT_PROPERTY_FORMATTER,
          source: PropertySource.TP,
        },
        {
          name: 'ts',
          value: makeRealTimestamp(1754580962747188031n),
          formatter: TIMESTAMP_NODE_FORMATTER,
        },
        {
          name: 'endTimestamp',
          value: makeRealTimestamp(1754580963548041327n),
          formatter: TIMESTAMP_NODE_FORMATTER,
        },
        {
          name: 'canceled',
          value: false,
          source: PropertySource.TP,
          formatter: DEFAULT_PROPERTY_FORMATTER,
        },
      ])
      .build();
    expected.setIsRoot(true);

    expect(await entries[1]?.getAllProperties()).toEqual(expected);
  });

  describe('extracts cuj type and cuj tag from cuj name', () => {
    let entries: HierarchyTreeNode[];

    beforeAll(async () => {
      await parser.query(`
        CREATE PERFETTO TABLE test_android_jank_cuj_with_tags AS
        SELECT
          1 AS cuj_id,
          upid,
          'LAUNCHER_APP_SWIPE::CUSTOM_TAG' AS cuj_name,
          ts,
          dur,
          ts_end,
          state,
          layer_id,
          cuj_slice_name
        FROM android_jank_cuj_with_index
        WHERE id = 0
        UNION ALL
        SELECT
          2 AS cuj_id,
          upid,
          'LAUNCHER_APP_SWIPE:CUSTOM_TAG' AS cuj_name,
          ts,
          dur,
          ts_end,
          state,
          layer_id,
          cuj_slice_name
        FROM android_jank_cuj_with_index
        WHERE id = 1
        UNION ALL
        SELECT
          3 AS cuj_id,
          upid,
          'LAUNCHER_APP_CLOSE_TO_HOME' AS cuj_name,
          ts,
          dur,
          ts_end,
          state,
          layer_id,
          cuj_slice_name
        FROM android_jank_cuj_with_index
        WHERE id = 2;
      `);

      spyOn(parser, 'getTableName').and.returnValue(
        'test_android_jank_cuj_with_tags',
      );
      entries = await parser.getAllEntries();
    });

    it('extracts cuj type and tag with double colon delimiter', async () => {
      const expected = new PropertyTreeBuilder()
        .setRootId('CujTrace')
        .setName('cuj')
        .setIsRoot(true)
        .setChildren([
          {
            name: 'cujType',
            value: 'LAUNCHER_APP_SWIPE',
            formatter: DEFAULT_PROPERTY_FORMATTER,
            source: PropertySource.TP,
          },
          {
            name: 'ts',
            value: makeRealTimestamp(1754580961363780030n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'endTimestamp',
            value: makeRealTimestamp(1754580961879076985n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'canceled',
            value: false,
            source: PropertySource.TP,
            formatter: DEFAULT_PROPERTY_FORMATTER,
          },
          {
            name: 'cujTag',
            value: 'CUSTOM_TAG',
            formatter: DEFAULT_PROPERTY_FORMATTER,
            source: PropertySource.TP,
          },
        ])
        .build();
      expected.setIsRoot(true);

      const entry = assertDefined(entries[0]);
      expect(await entry.getAllProperties()).toEqual(expected);
    });

    it('extracts cuj type and tag with single colon delimiter', async () => {
      const expected = new PropertyTreeBuilder()
        .setRootId('CujTrace')
        .setName('cuj')
        .setIsRoot(true)
        .setChildren([
          {
            name: 'cujType',
            value: 'LAUNCHER_APP_SWIPE',
            formatter: DEFAULT_PROPERTY_FORMATTER,
            source: PropertySource.TP,
          },
          {
            name: 'ts',
            value: makeRealTimestamp(1754580962747188031n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'endTimestamp',
            value: makeRealTimestamp(1754580963548041327n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'canceled',
            value: false,
            source: PropertySource.TP,
            formatter: DEFAULT_PROPERTY_FORMATTER,
          },
          {
            name: 'cujTag',
            value: 'CUSTOM_TAG',
            formatter: DEFAULT_PROPERTY_FORMATTER,
            source: PropertySource.TP,
          },
        ])
        .build();
      expected.setIsRoot(true);

      const entry = assertDefined(entries[1]);
      expect(await entry.getAllProperties()).toEqual(expected);
    });

    it('extracts cuj type without tag when delimiter is absent', async () => {
      const expected = new PropertyTreeBuilder()
        .setRootId('CujTrace')
        .setName('cuj')
        .setIsRoot(true)
        .setChildren([
          {
            name: 'cujType',
            value: 'LAUNCHER_APP_CLOSE_TO_HOME',
            formatter: DEFAULT_PROPERTY_FORMATTER,
            source: PropertySource.TP,
          },
          {
            name: 'ts',
            value: makeRealTimestamp(1754580962769690133n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'endTimestamp',
            value: makeRealTimestamp(1754580962846408020n),
            formatter: TIMESTAMP_NODE_FORMATTER,
          },
          {
            name: 'canceled',
            value: false,
            source: PropertySource.TP,
            formatter: DEFAULT_PROPERTY_FORMATTER,
          },
        ])
        .build();
      expected.setIsRoot(true);

      const entry = assertDefined(entries[2]);
      expect(await entry.getAllProperties()).toEqual(expected);
    });
  });
});

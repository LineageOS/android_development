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

import {makeConverterNoRteOffsets, makeElapsedTimestamp, makeZeroTimestamp, timestampEqualityTester,} from '@common/time/testing/test_helpers';
import {makeWarningTraceSearchQueryFailed} from '@parsers/helpers/warnings';
import {ParserSurfaceFlinger} from '@parsers/surface_flinger/parser_surface_flinger';
import {getPerfettoParser} from '@parsers/testing/fixture_utils';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {CoarseVersion} from '@trace_api/coarse_version';
import {TraceType} from '@trace_api/trace_type';

import {ParserSearch} from './parser_search';

describe('ParserSearch', () => {
  let userNotifierChecker: UserNotifierChecker;
  let parser: ParserSearch;

  beforeAll(() => {
    userNotifierChecker = new UserNotifierChecker();
    jasmine.addCustomEqualityTester(timestampEqualityTester);
  });

  afterEach(() => {
    userNotifierChecker.reset();
  });

  describe('valid query with timestamps', () => {
    beforeAll(async () => {
      parser = await createParser(
          'SELECT * FROM surfaceflinger_layers_snapshot',
      );
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('has expected trace type', () => {
      expect(parser.getTraceType()).toEqual(TraceType.SEARCH);
    });

    it('has expected coarse version', () => {
      expect(parser.getCoarseVersion()).toEqual(CoarseVersion.LATEST);
    });

    it('has expected descriptors', () => {
      expect(parser.getDescriptors()).toEqual([
        'SELECT * FROM surfaceflinger_layers_snapshot',
      ]);
    });

    it('has length entries equal to number of rows', () => {
      expect(parser.getLengthEntries()).toBe(21);
    });

    it('provides timestamps', () => {
      const expected = [
        makeElapsedTimestamp(14500282843n),
        makeElapsedTimestamp(14631249355n),
        makeElapsedTimestamp(15403446377n),
      ];
      const actual = parser.getTimestamps().slice(0, 3);
      expect(actual).toEqual(expected);
      userNotifierChecker.expectNone();
    });

    it('provides query result', async () => {
      const entry = await parser.getEntry(0);
      expect(entry.numRows()).toBe(21);
      const firstRow = entry.iter({});
      expect(firstRow.get('id')).toBe(0n);
      expect(firstRow.get('ts')).toBe(14500282843n);
    });
  });

  describe('valid query without timestamps', () => {
    beforeAll(async () => {
      parser = await createParser('SELECT * FROM surfaceflinger_layer');
      userNotifierChecker.expectNone();
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('has length entries equal to 1 so query result can be accessed', () => {
      expect(parser.getLengthEntries()).toBe(1);
    });

    it('provides one invalid timestamp so query result can be accessed', () => {
      expect(parser.getTimestamps()).toEqual([makeZeroTimestamp()]);
    });

    it('provides query result', async () => {
      const entry = await parser.getEntry(0);
      expect(entry.numRows()).toBe(1815);
      const firstRow = entry.iter({});
      expect(firstRow.get('id')).toBe(0n);
      expect(firstRow.get('snapshot_id')).toBe(0n);
      expect(firstRow.get('layer_id')).toBe(3n);
    });
  });

  describe('valid query without rows', () => {
    beforeAll(async () => {
      parser = await createParser('SELECT * FROM surfaceflinger_transactions');
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('has length entries equal to 1 so query result can be accessed', () => {
      expect(parser.getLengthEntries()).toBe(1);
    });

    it('provides one invalid timestamp so query result can be accessed', () => {
      expect(parser.getTimestamps()).toEqual([makeZeroTimestamp()]);
    });

    it('provides query result', async () => {
      const entry = await parser.getEntry(0);
      expect(entry.columns()).toEqual([
        'id',
        'ts',
        'arg_set_id',
        'base64_proto_id',
        'vsync_id',
      ]);
      expect(entry.numRows()).toBe(0);
    });
  });

  describe('valid query specifying alternative tsColumn', () => {
    beforeAll(async () => {
      parser = await createParser(
          'SELECT * FROM surfaceflinger_layers_snapshot',
          'id',
      );
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('uses specified tsColumn for timestamps', () => {
      const expected = [
        makeZeroTimestamp(),
        makeElapsedTimestamp(1n),
        makeElapsedTimestamp(2n),
      ];
      const actual = parser.getTimestamps().slice(0, 3);
      expect(actual).toEqual(expected);
      userNotifierChecker.expectNone();
    });
  });

  describe('valid query with zero bigints in tsColumn', () => {
    beforeAll(async () => {
      parser = await createParser(
          'SELECT 0 AS ts_zero, * FROM surfaceflinger_layers_snapshot',
          'ts_zero',
      );
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('defaults timestamps to zero due to zero bigint values', () => {
      const timestamps = parser.getTimestamps();
      expect(timestamps.length).toBe(21);
      timestamps.forEach((ts) => {
        expect(ts).toEqual(makeZeroTimestamp());
      });
    });

    it('returns length of entries as 1', () => {
      expect(parser.getLengthEntries()).toBe(1);
    });

    it('provides query result', async () => {
      const entry = await parser.getEntry(0);
      expect(entry.numRows()).toBe(21);
      const firstRow = entry.iter({});
      expect(firstRow.get('ts_zero')).toBe(0n);
    });
  });

  describe('valid query with mixed bigint and null tsColumn values', () => {
    beforeAll(async () => {
      parser = await createParser(
          'SELECT CASE WHEN id % 2 = 0 THEN ts ELSE NULL END AS ts_mix, * FROM surfaceflinger_layers_snapshot',
          'ts_mix',
      );
    }, 30000);

    afterEach(() => {
      userNotifierChecker.expectNone();
    });

    it('returns length of entries as the number of rows', () => {
      expect(parser.getLengthEntries()).toBe(21);
    });

    it('sets non-bigint rows to zero timestamps and valid rows to parsed timestamps',
       async () => {
         const timestamps = parser.getTimestamps();
         expect(timestamps.length).toBe(21);

         timestamps.forEach((timestamp, index) => {
           if (index % 2 === 0) {
             expect(timestamp.getValueNs() > 0n).toBeTrue();
           } else {
             expect(timestamp).toEqual(makeZeroTimestamp());
           }
         });
       });
  });

  it('notifies user of parsing error before throwing error', async () => {
    const createFailingParser = () => createParser('SELECT * FROM fake_table');
    await expectAsync(createFailingParser()).toBeRejected();
    userNotifierChecker.reset();
    try {
      parser = await createFailingParser();
    } catch (e) {
      userNotifierChecker.expectNotified([
        makeWarningTraceSearchQueryFailed((e as Error).message),
      ]);
    }
  });

  async function createParser(
      query: string,
      tsColumn?: string,
      ): Promise<ParserSearch> {
    await (
        (await getPerfettoParser(
             TraceType.SURFACE_FLINGER,
             'traces/perfetto/layers_trace.perfetto-trace',
             ))
            .parser as ParserSurfaceFlinger)
        .parse();
    parser = new ParserSearch(query, makeConverterNoRteOffsets(), tsColumn);
    await parser.parse();
    return parser;
  }
});

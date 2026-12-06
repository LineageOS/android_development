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

import {FilterFlag} from '@common/filter_flag';
import {makeElapsedTimestamp} from '@common/time/testing/test_helpers';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {TraceType} from '@trace_api/trace_type';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {TextFilter} from '@ui/shared/user_input/text_filter';

import {LogSelectFilter, LogTextFilter} from './log_filters';
import {LogPresenter} from './log_presenter';
import {LogEntry, LogField, LogHeader} from './ui_data_log';

describe('LogPresenter', () => {
  let presenter: LogPresenter<LogEntry>;
  const timestamp1 = makeElapsedTimestamp(1n);
  const timestamp2 = makeElapsedTimestamp(2n);
  const timestamp3 = makeElapsedTimestamp(3n);
  const timestamp4 = makeElapsedTimestamp(4n);
  const trace = new TraceBuilder<PropertyTreeNode>()
    .setType(TraceType.TRANSACTIONS)
    .setEntries([
      new PropertyTreeBuilder()
        .setRootId('Test Trace')
        .setName('entry 1')
        .build(),
      new PropertyTreeBuilder()
        .setRootId('Test Trace')
        .setName('entry 2')
        .build(),
      new PropertyTreeBuilder()
        .setRootId('Test Trace')
        .setName('entry 3')
        .build(),
      new PropertyTreeBuilder()
        .setRootId('Test Trace')
        .setName('entry 4')
        .build(),
    ])
    .setTimestamps([timestamp1, timestamp2, timestamp3, timestamp4])
    .build();

  const STRING_COLUMN = {
    name: 'String Column',
    cssClass: 'string-column',
  };
  const NUMBER_COLUMN = {
    name: 'Number Column',
    cssClass: 'number-column',
  };
  const TIMESTAMP_COLUMN = {
    name: 'Timestamp Column',
    cssClass: 'timestamp-column',
  };
  let stringFilter: LogTextFilter;
  let numberFilter: LogSelectFilter;
  let headers: LogHeader[];
  let testEntries: LogEntry[];

  describe('time-ordered entries', () => {
    beforeEach(async () => {
      presenter = new LogPresenter();
      testEntries = await buildTestEntries();
      presenter.setAllEntries(testEntries);
      checkIndices({});

      stringFilter = new LogTextFilter(
        new TextFilter('stringValue', [FilterFlag.KEEP_ONLY_MATCHES]),
      );
      numberFilter = new LogSelectFilter(['0', '1', '2', '3']);
      headers = [
        new LogHeader(STRING_COLUMN, stringFilter),
        new LogHeader(NUMBER_COLUMN, numberFilter),
        new LogHeader(TIMESTAMP_COLUMN),
      ];
    });

    it('applies filters to existing entries when headers updated', async () => {
      presenter.setHeaders(headers);
      expect(presenter.getHeaders()).toEqual(headers);
      expect(presenter.getFilteredEntries()).toEqual([
        testEntries[0],
        testEntries[2],
      ]);
      expect(presenter.getSearchMatches()).toEqual([]);
      checkIndices({});
    });

    it('applies existing filters when entries updated', async () => {
      presenter.setAllEntries([]);
      checkIndices({});

      presenter.setHeaders(headers);
      expect(presenter.getHeaders()).toEqual(headers);
      checkIndices({});

      presenter.setAllEntries(testEntries);
      expect(presenter.getFilteredEntries()).toEqual([
        testEntries[0],
        testEntries[2],
      ]);
      expect(presenter.getSearchMatches()).toEqual([]);
      checkIndices({});
    });

    it('updates search matches without updating filter', async () => {
      stringFilter.textFilter.flags = [];
      presenter.setHeaders(headers);
      presenter.setAllEntries(testEntries);
      expect(presenter.getHeaders()).toEqual(headers);
      expect(presenter.getFilteredEntries()).toEqual(testEntries);
      expect(presenter.getSearchMatches()).toEqual([0, 2]);
      checkIndices({});
    });

    it('changes filter application from filter to search on change', () => {
      presenter.setHeaders(headers);
      expect(presenter.getFilteredEntries().length).toBe(2);
      stringFilter.textFilter.flags = [];
      presenter.applyTextFilterChange(headers[0], stringFilter.textFilter);
      expect(presenter.getFilteredEntries().length).toBe(5);
      expect(presenter.getSearchMatches().length).toBe(2);
    });

    it('applies combination of filter and search', () => {
      stringFilter.textFilter.flags = [];
      numberFilter.updateFilterValue(['0', '1', '3']);
      presenter.setHeaders(headers);
      expect(presenter.getFilteredEntries().length).toBe(4);
      expect(presenter.getSearchMatches()).toEqual([0]);
    });

    it('applies log entry click', () => {
      presenter.applyLogEntryClick(1);
      checkIndices({selected: 1});

      // on same index, clears scroll but leaves current and selected unchanged
      presenter.applyTracePositionUpdate(trace.getEntry(0));
      presenter.applyLogEntryClick(1);
      checkIndices({selected: 1, current: 0});
    });

    it('applies arrow down press', () => {
      const arrowDown = () => presenter.applyArrowDownPress();
      // selects and scrolls to first index if no selected or current index
      testArrowPress(arrowDown, 0, 0, undefined);

      // selects next index after selected index
      testArrowPress(arrowDown, 1, 1, undefined);

      // handles index out of range by wrapping back around
      arrowDown();
      arrowDown();
      arrowDown();
      testArrowPress(arrowDown, 0, 0, undefined);

      // selects next index after current index
      presenter.applyTracePositionUpdate(trace.getEntry(0));
      testArrowPress(arrowDown, 1, 1, 0);

      // handles no entries
      presenter.setAllEntries([]);
      arrowDown();
      checkIndices({});
    });

    it('applies arrow down press - filter present', () => {
      presenter.setAllEntries(testEntries);
      presenter.setHeaders(headers);
      checkIndices({});

      const arrowDown = () => presenter.applyArrowDownPress();
      testArrowPress(arrowDown, 0, 0, undefined);
      testArrowPress(arrowDown, 1, 1, undefined);
      testArrowPress(arrowDown, 0, 0, undefined);
    });

    it('applies arrow down press - search present', () => {
      stringFilter.textFilter.flags = [];
      stringFilter.textFilter.filterString = 'string';
      presenter.setAllEntries(testEntries);
      presenter.setHeaders(headers);
      checkIndices({});

      const arrowDown = () => presenter.applyArrowDownPress();
      testArrowPress(arrowDown, 0, 0, undefined);
      testArrowPress(arrowDown, 2, 2, undefined);
      testArrowPress(arrowDown, 4, 4, undefined);
      testArrowPress(arrowDown, 0, 0, undefined);
    });

    it('applies arrow down press based on current index if search present', () => {
      stringFilter.textFilter.flags = [];
      presenter.setHeaders(headers);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 1, scroll: 1, current: 1});
      testArrowPress(() => presenter.applyArrowDownPress(), 2, 2, 1);
    });

    it('applies arrow up press', () => {
      const arrowUp = () => presenter.applyArrowUpPress();
      // selects first index if no selected or current index
      testArrowPress(arrowUp, 0, 0, undefined);

      // selects index before selected index
      presenter.applyLogEntryClick(2);
      testArrowPress(arrowUp, 1, 1, undefined);

      // handles index out of range by wrapping back around
      arrowUp();
      arrowUp();
      testArrowPress(arrowUp, 3, 3, undefined);

      // selects index before current index
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      testArrowPress(arrowUp, 0, 0, 1);

      // handles no entries
      presenter.setAllEntries([]);
      arrowUp();
      checkIndices({});
    });

    it('applies arrow up press - filter present', () => {
      presenter.setAllEntries(testEntries);
      presenter.setHeaders(headers);
      checkIndices({});

      const arrowUp = () => presenter.applyArrowUpPress();
      testArrowPress(arrowUp, 0, 0, undefined);
      testArrowPress(arrowUp, 1, 1, undefined);
    });

    it('applies arrow up press - search present', () => {
      stringFilter.textFilter.flags = [];
      stringFilter.textFilter.filterString = 'string';
      presenter.setAllEntries(testEntries);
      presenter.setHeaders(headers);
      checkIndices({});

      const arrowUp = () => presenter.applyArrowUpPress();
      testArrowPress(arrowUp, 0, 0, undefined);
      testArrowPress(arrowUp, 4, 4, undefined);
      testArrowPress(arrowUp, 2, 2, undefined);
      testArrowPress(arrowUp, 0, 0, undefined);
    });

    it('applies arrow up press based on current index if search present', () => {
      stringFilter.textFilter.flags = [];
      presenter.setHeaders(headers);
      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 3, scroll: 3, current: 3});
      testArrowPress(() => presenter.applyArrowUpPress(), 2, 2, 3);
    });

    it('applies trace position update', () => {
      // updates current index, clears selected index, scrolls to current index
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 1, scroll: 1, current: 1});

      // if no current entry, current index undefined
      presenter.applyTracePositionUpdate(undefined);
      checkIndices({});

      // if current entry filtered out, returns next entry by time
      updateStringFilterAndCheckEntries('stringValue', [
        testEntries[0],
        testEntries[2],
      ]);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 1, scroll: 1, current: 1});

      // handles no filtered entries
      updateStringFilterAndCheckEntries('no matches', []);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({});
      updateStringFilterAndCheckEntries('', testEntries);

      // handles no entries
      presenter.setAllEntries([]);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      presenter.applyArrowDownPress();
      checkIndices({});
    });

    it('applies text filter change', () => {
      updateStringFilterAndCheckEntries('stringValue', [
        testEntries[0],
        testEntries[2],
      ]);
      updateStringFilterAndCheckEntries('no matches', []);
      updateStringFilterAndCheckEntries('', testEntries);
    });

    it('applies select filter change', () => {
      updateNumberFilterAndCheckEntries(['0'], [testEntries[0]]);
      updateNumberFilterAndCheckEntries(
        ['0', '3'],
        [testEntries[0], testEntries[3], testEntries[4]],
      );
      updateNumberFilterAndCheckEntries([], testEntries);
    });

    it('retains selected index on select filter only if entry still available', () => {
      checkFilterIndexRetention(
        () => updateNumberFilter(['0', '2']),
        () => updateNumberFilter([]),
      );
    });

    it('retains selected index on text filter only if entry still available', () => {
      checkFilterIndexRetention(
        () => updateStringFilter('stringValue'),
        () => updateStringFilter(''),
      );
    });

    it('filters array values using joined string match', () => {
      const customEntries = [
        new LogEntry(
          trace.getEntry(0),
          [
            new LogField(STRING_COLUMN, ['part1', 'part2']),
            new LogField(NUMBER_COLUMN, 0),
            new LogField(TIMESTAMP_COLUMN, timestamp1),
          ],
          async () => await trace.getEntry(0).getValue(),
        ),
      ];
      const customPresenter = new LogPresenter();
      customPresenter.setAllEntries(customEntries);
      customPresenter.setHeaders(headers);

      stringFilter.updateFilterValue(['part1part2']);
      customPresenter.applyTextFilterChange(
        headers[0],
        stringFilter.textFilter,
      );
      expect(customPresenter.getFilteredEntries()).toEqual(customEntries);

      stringFilter.updateFilterValue(['part1,part2']);
      customPresenter.applyTextFilterChange(
        headers[0],
        stringFilter.textFilter,
      );
      expect(customPresenter.getFilteredEntries()).toEqual([]);
    });
  });

  describe('non time-ordered entries', () => {
    beforeEach(async () => {
      testEntries = await buildTestEntries();
      presenter = new LogPresenter(false);
      presenter.setAllEntries([testEntries[3]].concat(testEntries.slice(0, 3)));
      checkIndices({});

      stringFilter = new LogTextFilter(
        new TextFilter('stringValue', [FilterFlag.KEEP_ONLY_MATCHES]),
      );
      numberFilter = new LogSelectFilter(['0', '1', '2', '3']);
      headers = [
        new LogHeader(STRING_COLUMN, stringFilter),
        new LogHeader(NUMBER_COLUMN, numberFilter),
        new LogHeader(TIMESTAMP_COLUMN),
      ];
    });

    it('applies trace position update', async () => {
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 2, scroll: 2, current: 2});

      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 0, scroll: 0, current: 0});
    });

    it('maps to closest entry when target entry is filtered out', () => {
      stringFilter = new LogTextFilter(
        new TextFilter('stringValue', [FilterFlag.KEEP_ONLY_MATCHES]),
      );
      headers = [
        new LogHeader(STRING_COLUMN, stringFilter),
        new LogHeader(NUMBER_COLUMN),
        new LogHeader(TIMESTAMP_COLUMN),
      ];
      presenter.setHeaders(headers);
      expect(presenter.getFilteredEntries()).toEqual([
        testEntries[0],
        testEntries[2],
      ]);

      // Entry 1 is filtered out; closest next entry is entry 2 (filtered index 1)
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 1, scroll: 1, current: 1});

      // Entry 3 is filtered out; closest entry is entry 2 (filtered index 1)
      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 1, scroll: 1, current: 1});
    });

    it('maps to closest entry when entries are in reverse order', () => {
      presenter.setAllEntries([testEntries[2], testEntries[0]]);
      headers = [
        new LogHeader(STRING_COLUMN, stringFilter),
        new LogHeader(NUMBER_COLUMN),
        new LogHeader(TIMESTAMP_COLUMN),
      ];
      presenter.setHeaders(headers);
      expect(presenter.getFilteredEntries()).toEqual([
        testEntries[2],
        testEntries[0],
      ]);

      // Target entry 3: closest smaller is entry 2 at filtered index 0
      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 0, scroll: 0, current: 0});

      // Target entry 1: closest greater is entry 2 at filtered index 0
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 0, scroll: 0, current: 0});
    });

    it('maps to closest greater entry among multiple candidates', () => {
      // Target 1: both entry 2 (diff 1) and entry 3 (diff 2) are greater,
      // so closest is entry 2 at index 0
      presenter.setAllEntries([testEntries[2], testEntries[3]]);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 0, scroll: 0, current: 0});

      // Target 1: both greater, closest is entry 2 at index 1
      presenter.setAllEntries([testEntries[3], testEntries[2]]);
      presenter.applyTracePositionUpdate(trace.getEntry(1));
      checkIndices({selected: 1, scroll: 1, current: 1});
    });

    it('maps to closest smaller entry among multiple candidates', () => {
      // Target 3: both entry 0 (diff 3) and entry 1 (diff 2) are smaller,
      // so closest is entry 1 at index 1
      presenter.setAllEntries([testEntries[0], testEntries[1]]);
      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 1, scroll: 1, current: 1});

      // Target 3: both smaller, closest is entry 1 at index 0
      presenter.setAllEntries([testEntries[1], testEntries[0]]);
      presenter.applyTracePositionUpdate(trace.getEntry(3));
      checkIndices({selected: 0, scroll: 0, current: 0});
    });

    it('retains selected index on filter only if entry still available', () => {
      presenter.applyLogEntryClick(3);
      checkIndices({selected: 3});
      updateStringFilter('stringValue');

      checkIndices({selected: 1, scroll: 1});
      updateStringFilter('');
      checkIndices({selected: 3, scroll: 3});

      presenter.applyLogEntryClick(2);
      checkIndices({selected: 2});
      updateStringFilter('stringValue');

      checkIndices({});
      updateStringFilter('');
      checkIndices({});
    });
  });

  async function buildTestEntries(): Promise<LogEntry[]> {
    return [
      new LogEntry(
        trace.getEntry(0),
        [
          new LogField(STRING_COLUMN, 'stringValue'),
          new LogField(NUMBER_COLUMN, 0),
          new LogField(TIMESTAMP_COLUMN, timestamp1),
        ],
        async () => await trace.getEntry(0).getValue(),
      ),
      new LogEntry(
        trace.getEntry(1),
        [
          new LogField(STRING_COLUMN, 'differentValue'),
          new LogField(NUMBER_COLUMN, 1),
          new LogField(TIMESTAMP_COLUMN, timestamp2),
        ],
        async () => await trace.getEntry(1).getValue(),
      ),
      new LogEntry(
        trace.getEntry(2),
        [
          new LogField(STRING_COLUMN, 'stringValue'),
          new LogField(NUMBER_COLUMN, 2),
          new LogField(TIMESTAMP_COLUMN, timestamp3),
        ],
        async () => await trace.getEntry(2).getValue(),
      ),
      new LogEntry(
        trace.getEntry(3),
        [
          new LogField(STRING_COLUMN, 'differentValue'),
          new LogField(NUMBER_COLUMN, 3),
          new LogField(TIMESTAMP_COLUMN, timestamp4),
        ],
        async () => await trace.getEntry(3).getValue(),
      ),
      new LogEntry(
        trace.getEntry(3),
        [
          new LogField(STRING_COLUMN, 'string'),
          new LogField(NUMBER_COLUMN, 3),
          new LogField(TIMESTAMP_COLUMN, timestamp4),
        ],
        async () => await trace.getEntry(3).getValue(),
      ),
    ];
  }

  function testArrowPress(
    action: () => void,
    selected: number | undefined,
    scroll: number | undefined,
    current: number | undefined,
  ) {
    action();
    checkIndices({selected, scroll, current});
  }

  function checkFilterIndexRetention(
    updateFilter: () => void,
    clearFilter: () => void,
  ) {
    // selected index retained after filter as entry still present
    presenter.applyLogEntryClick(2);
    checkIndices({selected: 2});
    updateFilter();
    checkIndices({selected: 1, scroll: 1});
    clearFilter();
    checkIndices({selected: 2, scroll: 2});

    // selected index discarded after filter as entry filtered out
    presenter.applyLogEntryClick(1);
    checkIndices({selected: 1});
    updateFilter();
    checkIndices({});
    clearFilter();
    checkIndices({});
  }

  function checkIndices(res: {
    selected?: number;
    scroll?: number;
    current?: number;
  }) {
    expect(presenter.getSelectedIndex()).toBe(res.selected);
    expect(presenter.getScrollToIndex()).toBe(res.scroll);
    expect(presenter.getCurrentIndex()).toBe(res.current);
  }

  function updateStringFilterAndCheckEntries(
    value: string,
    expectedEntries: LogEntry[],
  ) {
    updateStringFilter(value);
    expect(presenter.getFilteredEntries()).toEqual(expectedEntries);
  }

  function updateStringFilter(value: string) {
    stringFilter.updateFilterValue([value]);
    presenter.applyTextFilterChange(headers[0], stringFilter.textFilter);
  }

  function updateNumberFilterAndCheckEntries(
    value: string[],
    expectedEntries: LogEntry[],
  ) {
    updateNumberFilter(value);
    expect(presenter.getFilteredEntries()).toEqual(expectedEntries);
  }

  function updateNumberFilter(value: string[]) {
    presenter.applySelectFilterChange(headers[1], value);
  }
});

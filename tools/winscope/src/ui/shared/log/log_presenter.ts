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
import {StringFilterPredicate} from '@common/string_filter_predicate';
import {
  binarySearch,
  binarySearchFirstGreater,
  binarySearchFirstGreaterOrEqual,
  binarySearchLastLessThan,
} from '@common/typed_array';
import {TraceEntry} from '@trace_api/trace';
import {TextFilter} from '@ui/shared/user_input/text_filter';

import {ColumnSpec, LogEntry, LogHeader} from './ui_data_log';

/**
 * A presenter for log.
 */
export class LogPresenter<Entry extends LogEntry> {
  private allEntries: Entry[] = [];
  private filteredEntries: Entry[] = [];
  private headers: LogHeader[] = [];
  private filterPredicates = new Map<ColumnSpec, StringFilterPredicate>();
  private searchPredicates = new Map<ColumnSpec, StringFilterPredicate>();
  private currentEntry: TraceEntry<unknown> | undefined;

  // these index values are based on current filtered entries
  private selectedIndex: number | undefined;
  private scrollToIndex: number | undefined;
  private currentIndex: number | undefined;
  private searchMatches: number[] = [];
  private originalIndicesOfAllEntries: number[] = [];

  constructor(private timeOrderedEntries = true) {}

  setAllEntries(value: Entry[]) {
    this.allEntries = value;
    this.updateFilteredEntries();
  }

  setHeaders(headers: LogHeader[]) {
    this.headers = headers;
    this.filterPredicates = new Map<ColumnSpec, StringFilterPredicate>();
    this.searchPredicates = new Map<ColumnSpec, StringFilterPredicate>();

    this.headers.forEach((header) => {
      if (!header.filter) return;
      const predicate = header.filter.getFilterPredicate();
      if (header.filter.keepOnlyMatches()) {
        this.filterPredicates.set(header.spec, predicate);
      } else {
        this.searchPredicates.set(header.spec, predicate);
      }
    });
    this.updateFilteredEntries();
    this.resetIndices();
  }

  getHeaders(): LogHeader[] {
    return this.headers;
  }

  getFilteredEntries(): Entry[] {
    return this.filteredEntries;
  }

  getSelectedIndex(): number | undefined {
    return this.selectedIndex;
  }

  getScrollToIndex(): number | undefined {
    return this.scrollToIndex;
  }

  getCurrentIndex(): number | undefined {
    return this.currentIndex;
  }

  getSearchMatches(): number[] {
    return this.searchMatches;
  }

  applyLogEntryClick(index: number) {
    if (this.selectedIndex === index) {
      this.scrollToIndex = undefined;
      return;
    }
    this.selectedIndex = index;
    this.scrollToIndex = undefined; // no scrolling
  }

  applyArrowDownPress() {
    if (this.searchPredicates.size > 0) {
      if (this.searchMatches.length === 0) {
        return;
      }
      this.applyArrowPressSearch(true);
    } else {
      this.applyArrowDownPressFilter();
    }
  }

  applyArrowUpPress() {
    if (this.searchPredicates.size > 0) {
      if (this.searchMatches.length === 0) {
        return;
      }
      this.applyArrowPressSearch(false);
    } else {
      this.applyArrowUpPressFilter();
    }
  }

  applyTracePositionUpdate(entry: TraceEntry<unknown> | undefined) {
    this.currentEntry = entry;
    this.resetIndices();
  }

  applyTextFilterChange(header: LogHeader, value: TextFilter) {
    const filter = assertDefined(header.filter);
    const filterString = value.filterString;
    filter.updateFilterValue([filterString]);

    let map: Map<ColumnSpec, StringFilterPredicate>;
    if (filter.keepOnlyMatches()) {
      map = this.filterPredicates;
      this.searchPredicates.delete(header.spec);
    } else {
      map = this.searchPredicates;
      this.filterPredicates.delete(header.spec);
    }

    if (filterString.length > 0) {
      map.set(header.spec, filter.getFilterPredicate());
    } else {
      map.delete(header.spec);
    }
    this.updateEntriesAfterFilterChange();
  }

  applySelectFilterChange(header: LogHeader, value: string[]) {
    const filter = assertDefined(header.filter);
    filter.updateFilterValue(value);
    if (value.length > 0) {
      this.filterPredicates.set(
        header.spec,
        assertDefined(header.filter).getFilterPredicate(),
      );
    } else {
      this.filterPredicates.delete(header.spec);
    }
    this.updateEntriesAfterFilterChange();
  }

  private updateEntriesAfterFilterChange() {
    const selectedOriginalIndex =
      this.selectedIndex !== undefined
        ? this.filteredEntries.at(this.selectedIndex)?.traceEntry.getIndex()
        : undefined;
    this.updateFilteredEntries();
    this.currentIndex = this.getCurrentTracePositionIndex();
    this.selectedIndex =
      this.getFilteredIndexFromOriginalIndex(selectedOriginalIndex, true) ??
      this.currentIndex;
    this.scrollToIndex = this.selectedIndex;
  }

  private setSelectedLogByIndex(index: number) {
    if (this.selectedIndex === index || this.filteredEntries.length === 0) {
      return;
    }
    this.selectedIndex = index;
    this.scrollToIndex = index;
  }

  private resetIndices() {
    this.currentIndex = this.getCurrentTracePositionIndex();
    this.selectedIndex = this.currentIndex;
    this.scrollToIndex = this.currentIndex;
  }

  private updateFilteredEntries() {
    this.filteredEntries = this.allEntries.filter((entry) => {
      for (const [spec, predicate] of this.filterPredicates) {
        const field = entry.fields.find((f) => f.spec === spec);
        const entryValue = field?.getFilterValueMatch();
        if (entryValue === undefined) {
          continue;
        }
        if (!predicate(entryValue)) {
          return false;
        }
      }
      return true;
    });
    if (this.filteredEntries.length === 0) {
      this.currentIndex = undefined;
      this.selectedIndex = undefined;
      this.scrollToIndex = undefined;
    }
    this.originalIndicesOfAllEntries = this.filteredEntries.map((entry) =>
      entry.traceEntry.getIndex(),
    );
    this.updateSearchMatches();
  }

  private updateSearchMatches() {
    if (this.searchPredicates.size === 0) {
      this.searchMatches = [];
      return;
    }
    const searchMatches: number[] = [];
    this.filteredEntries.forEach((entry, filteredIndex) => {
      for (const [spec, predicate] of this.searchPredicates) {
        const field = entry.fields.find((f) => f.spec === spec);
        const entryValue = field?.getFilterValueMatch();
        if (entryValue === undefined) {
          continue;
        }
        if (!predicate(entryValue)) {
          return;
        }
      }
      searchMatches.push(filteredIndex);
    });
    this.searchMatches = searchMatches;
  }

  private getCurrentTracePositionIndex(): number | undefined {
    const target = this.currentEntry?.getIndex();
    return this.getFilteredIndexFromOriginalIndex(target, false);
  }

  private getFilteredIndexFromOriginalIndex(
    originalIndex: number | undefined,
    exactMatch: boolean,
  ): number | undefined {
    if (originalIndex === undefined) {
      return undefined;
    }
    if (this.originalIndicesOfAllEntries.length === 0) {
      return undefined;
    }
    const fallback = exactMatch
      ? undefined
      : this.originalIndicesOfAllEntries.length - 1;

    if (this.timeOrderedEntries) {
      const searchStrategy = exactMatch
        ? binarySearch
        : binarySearchFirstGreaterOrEqual;
      return (
        searchStrategy(this.originalIndicesOfAllEntries, originalIndex) ??
        fallback
      );
    }

    let closestGreaterIdx: number | undefined;
    let minGreaterDiff = Infinity;
    let closestSmallerIdx: number | undefined;
    let minSmallerDiff = Infinity;

    for (let idx = 0; idx < this.originalIndicesOfAllEntries.length; idx++) {
      const orig = this.originalIndicesOfAllEntries[idx];
      if (orig === originalIndex) {
        return idx;
      }
      if (orig > originalIndex) {
        const diff = orig - originalIndex;
        if (diff < minGreaterDiff) {
          minGreaterDiff = diff;
          closestGreaterIdx = idx;
        }
      } else {
        const diff = originalIndex - orig;
        if (diff < minSmallerDiff) {
          minSmallerDiff = diff;
          closestSmallerIdx = idx;
        }
      }
    }
    if (exactMatch) {
      return undefined;
    }
    return closestGreaterIdx ?? closestSmallerIdx ?? fallback;
  }

  private applyArrowPressSearch(isDown: boolean) {
    const currSelectedIndex = this.selectedIndex;
    const firstMatch = this.searchMatches[0];
    const limit = isDown ? this.searchMatches.length - 1 : 0;
    if (currSelectedIndex !== undefined) {
      const currMatch = this.searchMatches.indexOf(currSelectedIndex);
      if (currMatch !== -1) {
        if (currMatch === limit) {
          const wrapAround = isDown
            ? firstMatch
            : this.searchMatches[this.searchMatches.length - 1];
          this.setSelectedLogByIndex(wrapAround);
          return;
        }
        const delta = isDown ? 1 : -1;
        this.setSelectedLogByIndex(this.searchMatches[currMatch + delta]);
        return;
      }
    }

    if (this.currentIndex === undefined) {
      this.setSelectedLogByIndex(firstMatch);
      return;
    }

    const search = isDown ? binarySearchFirstGreater : binarySearchLastLessThan;
    const adjMatchIndex = search(this.searchMatches, this.currentIndex);
    if (adjMatchIndex !== undefined) {
      this.setSelectedLogByIndex(this.searchMatches[adjMatchIndex]);
      return;
    }
    this.setSelectedLogByIndex(firstMatch);
  }

  private applyArrowDownPressFilter() {
    const index = this.selectedIndex ?? this.currentIndex;
    if (index === undefined || index >= this.filteredEntries.length - 1) {
      this.setSelectedLogByIndex(0);
      return;
    }
    this.setSelectedLogByIndex(index + 1);
  }

  private applyArrowUpPressFilter() {
    const index = this.selectedIndex ?? this.currentIndex;
    if (index === undefined) {
      this.setSelectedLogByIndex(0);
      return;
    }
    if (index > 0) {
      this.setSelectedLogByIndex(index - 1);
      return;
    }
    this.setSelectedLogByIndex(this.filteredEntries.length - 1);
  }
}

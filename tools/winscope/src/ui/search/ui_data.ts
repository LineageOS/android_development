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

import {LogEntry, LogHeader, UiDataLog} from '@ui/shared/log/ui_data_log';

export class UiData {
  currentSearches: CurrentSearch[] = [];
  savedSearches: ListedSearch[] = [];
  recentSearches: ListedSearch[] = [];
  lastTraceFailed = false;
  initialized = false;
  searchViews: string[] = [];
  isDarkMode?: boolean;

  static createEmpty() {
    return new UiData();
  }
}

/**
 * A class that stores the current search.
 */
export class CurrentSearch {
  constructor(
      readonly uid: number,
      public query?: string,
      public result?: SearchResult,
  ) {}
}

export class SearchResultEntry extends LogEntry {
  override formatForClipboard(timeOnly: boolean): string {
    return this.fields
        .map((field) => {
          const value = field.format(timeOnly);
          const needsQuoting = value.includes('\n') || value.includes('\t') ||
              value.includes('"');
          if (needsQuoting) {
            return `"${value.replace(/"/g, '""')}"`;
          }
          return value;
        })
        .join('\t');
  }
}

/**
 * A class that stores the search result for a given search query.
 */
export class SearchResult implements UiDataLog {
  selectedIndex: undefined|number = undefined;
  scrollToIndex: undefined|number = undefined;
  currentIndex: undefined|number = undefined;
  isFetchingData = false;
  checkScrollViewportCount = 0;

  constructor(
      readonly headers: LogHeader[],
      readonly entries: SearchResultEntry[],
  ) {}
}

/**
 * A class that stores a listed search.
 */
export class ListedSearch {
  readonly timeMs: number;
  constructor(
      readonly query: string,
      readonly name = query,
      timeMs?: number,
  ) {
    this.timeMs = timeMs ?? Date.now();
  }
}

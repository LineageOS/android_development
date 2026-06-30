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

import {CdkAccordionItem, CdkAccordionModule} from '@angular/cdk/accordion';
import {CdkMenuModule} from '@angular/cdk/menu';
import {afterNextRender, Component, computed, effect, ElementRef, output, signal, TemplateRef, untracked, viewChild, viewChildren, Signal} from '@angular/core';
import {FormControl, FormsModule, ReactiveFormsModule, ValidationErrors, Validators,} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';
import {MatTabChangeEvent, MatTabGroup, MatTabsModule,} from '@angular/material/tabs';
import {MatTooltipModule} from '@angular/material/tooltip';
import {CollapsedSectionsComponent} from '@app/shared/collapsible_sections/collapsed_sections_component';
import {CollapsibleSectionTitleComponent} from '@app/shared/collapsible_sections/collapsible_section_title_component';
import {CollapsibleSectionType} from '@app/shared/collapsible_sections/collapsible_section_type';
import {CollapsibleSections} from '@app/shared/collapsible_sections/collapsible_sections';
import {LogComponent} from '@app/shared/log_view/log_component';
import {ViewerComponent} from '@app/shared/viewers/viewer_component';
import {assertDefined} from '@common/assert';
import {Timestamp} from '@common/time/time';
import {TimeDuration} from '@common/time/time_duration';
import {TIME_UNIT_TO_NANO} from '@common/time/time_units';
import {Downloader} from '@compat/download';
import {Analytics} from '@logging/analytics';
import {UserNotifier} from '@services/user_notifier';
import {CurrentSearch, ListedSearch, UiData} from '@ui/search/ui_data';
import {ClickableProperty, LogFilterChangeDetail, LogHeader, LogTextFilterChangeDetail,} from '@ui/shared/log/ui_data_log';
import {SaveQueryClickDetail, SearchQueryClickDetail, TimestampClickDetail,} from '@ui/shared/viewers/viewer_event_details';
import {makeWarningExportTooLarge, makeWarningFailedToExportToCsv, makeWarningNoResultsToExport,} from '@ui/trace_loading/warnings';

import {ActiveSearchComponent} from './active_search_component';
import {ListItemOption, SearchListComponent} from './search_list_component';
import {SEARCH_VIEWS} from './trace_search_initializer';

/**
 * Component for the Search viewer.
 */
@Component({
  standalone: true,
  imports: [
    CollapsedSectionsComponent,
    CollapsibleSectionTitleComponent,
    LogComponent,
    ActiveSearchComponent,
    SearchListComponent,
    MatFormFieldModule,
    MatInputModule,
    FormsModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    CdkMenuModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    CdkAccordionModule,
    MatDividerModule,
  ],
  selector: 'viewer-search',
  templateUrl: './viewer_search_component.ng.html',
  styleUrls: ['./viewer_search_component.scss'],
  host: {
    '(window:resize)': 'onResize()',
  },
})
export class ViewerSearchComponent extends ViewerComponent<UiData> {
  saveQueryField: Signal<TemplateRef<unknown>|undefined> = viewChild<TemplateRef<unknown>>('saveQueryField');
  globalSearchTitle: Signal<ElementRef<HTMLElement>|undefined> = viewChild<ElementRef<HTMLElement>>('globalSearchTitle');
  matTabGroups: Signal<readonly MatTabGroup[]> = viewChildren(MatTabGroup);
  activeSearchComponents: Signal<readonly ActiveSearchComponent[]> = viewChildren(ActiveSearchComponent);

  readonly onLogFilterChange =
      output<{detail: LogFilterChangeDetail; uid: number;}>();
  readonly onLogTextFilterChange =
      output<{detail: LogTextFilterChangeDetail; uid: number;}>();
  readonly onLogEntryClick = output<{detail: number; uid: number}>();
  readonly onResultTimestampClick =
      output<{detail: TimestampClickDetail; uid: number;}>();
  readonly onArrowDownPress = output<number>();
  readonly onArrowUpPress = output<number>();
  readonly onToggleValuesAsTimestamps =
      output<{detail: LogHeader; uid: number;}>();
  readonly onToggleValuesAsTraceTimestamps =
      output<{detail: LogHeader; uid: number;}>();

  readonly globalSearchSectionClick = output<void>();
  readonly searchQueryChange = output<SearchQueryClickDetail>();
  readonly saveQuery = output<SaveQueryClickDetail>();
  readonly clearQueryChange = output<number>();
  readonly addQueryChange = output<string|undefined>();
  readonly deleteSavedQuery = output<ListedSearch>();

  readonly collapsibleSections = new CollapsibleSections([
    {
      type: CollapsibleSectionType.GLOBAL_SEARCH,
      label: CollapsibleSectionType.GLOBAL_SEARCH,
      isCollapsed: false,
    },
    {
      type: CollapsibleSectionType.SEARCH_RESULTS,
      label: CollapsibleSectionType.SEARCH_RESULTS,
      isCollapsed: false,
    },
    {
      type: CollapsibleSectionType.HOW_TO_SEARCH,
      label: CollapsibleSectionType.HOW_TO_SEARCH,
      isCollapsed: false,
    },
  ]);
  readonly searchSections = signal<SearchSection[]>([]);
  readonly initializing = signal(false);
  menuSaveQueryNameControl = this.makeSaveQueryNameControl();
  readonly runningQueryUid = signal<number|undefined>(undefined);
  readonly searchTabIndex = signal(0);

  private readonly runFromOptions = signal(false);
  private readonly editFromOptions = signal(false);
  private readonly globalSearchTitleHeight = signal(48);
  private readonly currentSearches = signal<CurrentSearch[]|undefined>([]);

  readonly getTabsHeight = computed(() => {
    return 'calc(100% - ' + this.globalSearchTitleHeight() + 'px)';
  });

  private readonly editOption: ListItemOption = {
    name: 'Edit',
    icon: 'edit',
    onClickCallback:
        (search: ListedSearch) => {
          this.onEditQueryClick(search);
        },
  };
  private readonly saveOption: ListItemOption = {
    name: 'Save',
    icon: 'save',
  };
  readonly savedSearchOptions: ListItemOption[] = [
    {
      name: 'Run',
      icon: 'play_arrow',
      onClickCallback:
          (search: ListedSearch) => {
            Analytics.TraceSearch.logQueryRequested('saved');
            this.onRunQueryFromOptionsClick(search);
          },
    },
    this.editOption,
    {
      name: 'Delete',
      icon: 'delete',
      onClickCallback:
          (search: ListedSearch) => {
            this.onDeleteQueryClick(search);
          },
    },
  ];
  readonly recentSearchOptions: ListItemOption[] = [
    {
      name: 'Run',
      icon: 'play_arrow',
      onClickCallback:
          (search: ListedSearch) => {
            Analytics.TraceSearch.logQueryRequested('recent');
            this.onRunQueryFromOptionsClick(search);
          },
    },
    this.editOption,
    this.saveOption,
  ];
  readonly globalSearchText = `
     Write an SQL query in the field below, and run the search. \
     Results will be shown in a tabular view and you can optionally visualize them in the timeline. \
  `;
  readonly SEARCH_VIEWS = SEARCH_VIEWS;

  constructor() {
    super();

    effect(() => {
      const data = this.inputData();
      untracked(() => {
        if (this.initializing() && data?.initialized) {
          this.initializing.set(false);
        }
        this.updateSearchSections();
        if (this.tryPropagateRunFromOptions()) {
          return;
        }
        this.tryHandleQueryCompleted();
      });
    });

    afterNextRender(() => {
      this.globalSearchTitleHeight.set(
          this.globalSearchTitle()?.nativeElement.clientHeight ?? 48,
      );
      this.saveOption.menu = this.saveQueryField();
    });
  }

  ngAfterViewChecked() {
    this.tryPropagateEditFromOptions();
  }

  onGlobalSearchClick() {
    if (!this.initializing() && !this.inputData()?.initialized) {
      this.initializing.set(true);
      this.globalSearchSectionClick.emit();
    }
  }

  searchQuery(query: string, uid: number) {
    this.runningQueryUid.set(uid);
    const sectionIndex = this.searchSections().findIndex((s) => s.uid === uid);
    const section = assertDefined(this.searchSections()[sectionIndex]);

    this.searchSections.update((prevSections) => {
      const newSections = [...prevSections];
      newSections[sectionIndex] = {
        ...section,
        lastQueryExecutionTime: undefined,
        lastQueryStartTime: Date.now(),
      };
      return newSections;
    });

    this.searchQueryChange.emit(new SearchQueryClickDetail(query, uid));
  }

  onSaveQueryClick(query: string, control: FormControl) {
    if (control.invalid) {
      return;
    }
    this.saveQuery.emit(
        new SaveQueryClickDetail(query, assertDefined(control.value)),
    );
    Analytics.TraceSearch.logQuerySaved();
    control.reset();
  }

  onHeaderClick(accordionItem: CdkAccordionItem) {
    accordionItem.toggle();
  }

  clearQuery(uid: number) {
    this.clearQueryChange.emit(uid);
  }

  addQuery(query?: string) {
    this.addQueryChange.emit(query);
  }

  getCurrentSearchesWithResults(): CurrentSearch[] {
    return assertDefined(this.inputData())
        .currentSearches.filter(
            (search) => search.result !== undefined,
        );
  }

  getCurrentSearchByUid(uid: number): CurrentSearch|undefined {
    return this.inputData()?.currentSearches.find(
        (search) => search.uid === uid,
    );
  }

  getExecutedQueryForSearchSection(uid: number): string|undefined {
    return this.runningQueryUid() !== uid ?
        this.getCurrentSearchByUid(uid)?.query :
        undefined;
  }

  getQueryLabel(uid: number): string {
    return 'Query ' + uid;
  }

  showResultsPlaceholder(): boolean {
    return (
        this.runningQueryUid() === undefined &&
        this.getCurrentSearchesWithResults().length === 0);
  }

  onSearchTabChanged() {
    const activeSearchComponents = this.activeSearchComponents();
    const finalComponent = activeSearchComponents.at(
        activeSearchComponents.length - 1,
    );
    if (this.searchTabIndex() === 0) {
      finalComponent?.elementRef.nativeElement.scrollIntoView();
    }
  }

  onResize() {
    this.globalSearchTitleHeight.set(
        this.globalSearchTitle()?.nativeElement.clientHeight ?? 48,
    );
  }

  onResultTabChange(event: MatTabChangeEvent) {
    const res = this.getCurrentSearchesWithResults().at(event.index)?.result;
    if (!res) {
      return;
    }
    res.checkScrollViewportCount++;
  }

  async exportToCsv(
      search: CurrentSearch,
      downloadCsv =
          async (csvContent: string, fileName: string) => {
            await new Downloader().downloadCsv(csvContent, fileName);
          },
  ) {
    try {
      const result = search.result;
      if (result == null) return;

      if (result.entries.length === 0) {
        UserNotifier.add(makeWarningNoResultsToExport()).notify();
        return;
      }

      const MAX_ROWS = 100000;
      if (result.entries.length > MAX_ROWS) {
        UserNotifier.add(makeWarningExportTooLarge(MAX_ROWS)).notify();
        return;
      }

      const headers = result.headers.map((h) => this.escapeCsv(h.spec.name));
      const rows = result.entries.map((entry) => {
        return entry.fields.map((field) => {
          const value = field.value;
          if (value instanceof Timestamp) {
            return this.escapeCsv(value.format());
          }
          if (Array.isArray(value)) {
            const stringValue =
                value
                    .map((item) => {
                      if (typeof item === 'object' && item !== null &&
                          'propertyValue' in item) {
                        return (item as ClickableProperty).propertyValue;
                      }
                      return String(item);
                    })
                    .join(', ');
            return this.escapeCsv(stringValue);
          }
          return this.escapeCsv(String(value ?? ''));
        });
      });

      const csvContent = [
        headers.join(','),
        ...rows.map((r) => r.join(',')),
      ].join('\n');

      await downloadCsv(
          '\ufeff' + csvContent,
          `search_results_${search.uid}.csv`,
      );

      Analytics.TraceSearch.logQueryExportedToCsv();
    } catch (e) {
      UserNotifier
          .add(
              makeWarningFailedToExportToCsv(
                  e instanceof Error ? e.message : ''),
              )
          .notify();
      Analytics.TraceSearch.logQueryExportFailed();
    }
  }

  onSearchTabIndexChange(index: number) {
    this.searchTabIndex.set(index);
  }

  private escapeCsv(value: string): string {
    if (value.includes(',') || value.includes('"') || value.includes('\n') ||
        value.includes('\r')) {
      return `"${value.replace(/"/g, '""')}"`;
    }
    return value;
  }

  private updateSearchSections() {
    const currentSearches = this.inputData()?.currentSearches;
    const currentUids = currentSearches?.map((s) => s.uid) ?? [];

    this.searchSections.update((prevSections) => {
      const newSections = [...prevSections];
      currentSearches?.forEach((search) => {
        if (!newSections.some((s) => s.uid === search.uid)) {
          newSections.push({
            uid: search.uid,
            saveQueryNameControl: this.makeSaveQueryNameControl(),
          });
        }
      });
      return newSections.filter((s) => currentUids.includes(s.uid));
    });

    this.currentSearches.set(currentSearches);
  }

  private tryPropagateRunFromOptions(): boolean {
    const inputData = this.inputData();
    if (this.runFromOptions() && this.runningQueryUid() === undefined &&
        inputData?.currentSearches) {
      const lastSearch =
          inputData.currentSearches[inputData.currentSearches.length - 1];
      this.searchQuery(assertDefined(lastSearch.query), lastSearch.uid);
      this.runFromOptions.set(false);
      return true;
    }
    return false;
  }

  private tryPropagateEditFromOptions() {
    if (this.editFromOptions()) {
      const currentSearches = assertDefined(this.inputData()).currentSearches;
      const activeSearchComponents = this.activeSearchComponents();
      if (currentSearches.length !== activeSearchComponents?.length) {
        return;
      }
      const lastSearch = currentSearches[currentSearches.length - 1];
      if (lastSearch.query) {
        this.updateLastSectionTextAndShowTab(lastSearch.query);
        this.editFromOptions.set(false);
      }
    }
  }

  private updateLastSectionTextAndShowTab(text: string) {
    const section = assertDefined(
        this.activeSearchComponents().at(this.searchSections().length - 1),
    );
    section.updateText(text);
    this.searchTabIndex.set(0);
  }

  private tryHandleQueryCompleted() {
    const runningUid = this.runningQueryUid();
    const currentSearch = runningUid !== undefined ?
        this.getCurrentSearchByUid(runningUid) :
        undefined;

    if (runningUid !== undefined && currentSearch !== undefined) {
      const sectionIndex = this.searchSections().findIndex(
          (s) => s.uid === runningUid,
      );
      const section = this.searchSections()[sectionIndex];

      if (!this.inputData()?.lastTraceFailed) {
        this.activeSearchComponents()
            ?.at(sectionIndex)
            ?.updateText(currentSearch?.query ?? '');
        section.saveQueryNameControl.setValue(this.getQueryLabel(runningUid));
        const matTabGroups = this.matTabGroups();
        matTabGroups[matTabGroups.length - 1].selectedIndex = sectionIndex;
      }

      const executionTimeMs =
          Date.now() - assertDefined(section.lastQueryStartTime);
      Analytics.TraceSearch.logQueryExecutionTime(executionTimeMs);

      const lastQueryExecutionTime =
          new TimeDuration(
              BigInt(executionTimeMs) * TIME_UNIT_TO_NANO.ms,
              )
              .format();

      this.searchSections.update((prevSections) => {
        const newSections = [...prevSections];
        newSections[sectionIndex] = {
          ...section,
          lastQueryExecutionTime,
          lastQueryStartTime: undefined,
        };
        return newSections;
      });

      this.runningQueryUid.set(undefined);
    }
  }

  private onRunQueryFromOptionsClick(search: ListedSearch) {
    const lastUid = this.getLastUid();
    if (this.getCurrentSearchByUid(lastUid)?.result) {
      this.runFromOptions.set(true);
      this.addQuery(search.query);
    } else {
      this.searchQuery(search.query, lastUid);
    }
  }

  private getLastUid(): number {
    return this.searchSections()[this.searchSections().length - 1].uid;
  }

  private onEditQueryClick(search: ListedSearch) {
    const currentSearches = assertDefined(this.inputData()).currentSearches;
    const lastCurrentSearch = currentSearches[currentSearches.length - 1];
    if (lastCurrentSearch.result !== undefined) {
      this.editFromOptions.set(true);
      this.addQuery(search.query);
      return;
    }
    this.updateLastSectionTextAndShowTab(search.query);
  }

  private onDeleteQueryClick(search: ListedSearch) {
    this.deleteSavedQuery.emit(search);
  }

  private makeSaveQueryNameControl() {
    return new FormControl(
        '',
        assertDefined(
            Validators.compose([
              Validators.required,
              (control: FormControl) => this.validateSearchQuerySaveName(
                  control,
                  this.inputData()?.savedSearches ?? [],
                  ),
            ]),
            ),
    );
  }

  private validateSearchQuerySaveName(
      control: FormControl,
      savedSearches: ListedSearch[],
      ): ValidationErrors|null {
    const valid = control.value &&
        !savedSearches.some((search) => search.name === control.value);
    return !valid ? {invalidInput: control.value} : null;
  }
}

interface SearchSection {
  uid: number;
  saveQueryNameControl: FormControl;
  lastQueryExecutionTime?: string;
  lastQueryStartTime?: number;
}

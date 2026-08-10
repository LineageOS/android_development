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

import {Clipboard, ClipboardModule} from '@angular/cdk/clipboard';
import {CdkMenuModule} from '@angular/cdk/menu';
import {
  CdkVirtualScrollViewport,
  ScrollingModule,
} from '@angular/cdk/scrolling';
import {TestBed} from '@angular/core/testing';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatPseudoCheckboxModule} from '@angular/material/core';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatProgressSpinnerModule} from '@angular/material/progress-spinner';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {CollapsedSectionsComponent} from '@app/shared/collapsible_sections/collapsed_sections_component';
import {CollapsibleSectionTitleComponent} from '@app/shared/collapsible_sections/collapsible_section_title_component';
import {PropertiesComponent} from '@app/shared/properties/properties_component';
import {
  VirtualRow,
  VirtualScrollViewportComponent,
} from '@app/shared/scroll/virtual_scroll_viewport_component';
import {SearchBoxComponent} from '@app/shared/search_box/search_box_component';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {KeyboardEventKey} from '@common/dom';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {
  makeElapsedTimestamp,
  makeRealTimestamp,
} from '@common/time/testing/test_helpers';
import {Timestamp} from '@common/time/time';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {LogSelectFilter, LogTextFilter} from '@ui/shared/log/log_filters';
import {
  ColumnSpec,
  LogEntry,
  LogField,
  LogFilterChangeDetail,
  LogHeader,
  LogTextFilterChangeDetail,
} from '@ui/shared/log/ui_data_log';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {TimestampClickDetail} from '@ui/shared/viewers/viewer_event_details';

import {LogComponent} from './log_component';
import {SelectWithFilterComponent} from './select_with_filter_component';

describe('LogComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const testColumn1: ColumnSpec = {
    name: 'test1',
    cssClass: 'test-1',
    canFilterBySingleOption: true,
  };
  const testColumn2: ColumnSpec = {
    name: 'test2',
    cssClass: 'test-2',
    canFilterBySingleOption: true,
  };
  const testColumn3: ColumnSpec = {name: 'test3', cssClass: 'test-3'};
  const testColumn4: ColumnSpec = {
    name: 'test4',
    cssClass: 'test-4',
    canFilterBySingleOption: true,
  };

  const tooltipMessage = 'Test tooltip message';

  let component: LogComponent;
  let dom: DOMTestHelper<LogComponent>;
  let mockCopyText: jasmine.Spy;

  beforeEach(async () => {
    mockCopyText = jasmine.createSpy();
    await TestBed.configureTestingModule({
      providers: [{provide: Clipboard, useValue: {copy: mockCopyText}}],
      imports: [
        ScrollingModule,
        MatFormFieldModule,
        FormsModule,
        MatInputModule,
        NoopAnimationsModule,
        MatSelectModule,
        MatDividerModule,
        MatButtonModule,
        MatIconModule,
        MatPseudoCheckboxModule,
        MatProgressSpinnerModule,
        MatTooltipModule,
        ClipboardModule,
        CdkMenuModule,
        LogComponent,
        SelectWithFilterComponent,
        CollapsedSectionsComponent,
        CollapsibleSectionTitleComponent,
        PropertiesComponent,
        SearchBoxComponent,
        VirtualScrollViewportComponent,
        VirtualRow,
        CdkVirtualScrollViewport,
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(LogComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    await setComponentInputData();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders filters', () => {
    expect(dom.findAll('.entries .filter').length).toBe(3);
  });

  it('renders entries', () => {
    const scroll = dom.get('.scroll');
    const entryText = scroll.get('.entry');
    entryText.checkText('Test tag');
    entryText.checkText('123');
    entryText.checkText('2ns');
  });

  it('emits event and scrolls to first entry on button click', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    const timestampSpy = spyOn(component.timestampClick, 'emit');
    await dom.findAndClick('.go-to-first-entry');
    expect(spy).toHaveBeenCalledOnceWith(0);
    expect(timestampSpy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(component.entries()[0].traceEntry),
    );

    // still scrolls when auto scroll is off
    spy.calls.reset();
    timestampSpy.calls.reset();
    await toggleAutoScroll();
    await dom.findAndClick('.go-to-first-entry');
    expect(spy).toHaveBeenCalledOnceWith(0);
    expect(timestampSpy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(component.entries()[0].traceEntry),
    );
  });

  it('scrolls to current entry on button click', async () => {
    dom.setComponentInput('currentIndex', 1);
    await dom.whenStable();
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    await dom.findAndClick('.go-to-current-entry');
    expect(spy).toHaveBeenCalledOnceWith(1);

    // still scrolls when auto scroll is off
    spy.calls.reset();
    await toggleAutoScroll();
    await dom.findAndClick('.go-to-current-entry');
    expect(spy).toHaveBeenCalledOnceWith(1);
  });

  it('emits event and scrolls to last entry on button click', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    const timestampSpy = spyOn(component.timestampClick, 'emit');
    await dom.findAndClick('.go-to-last-entry');
    expect(spy).toHaveBeenCalledOnceWith(1);
    expect(timestampSpy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(component.entries()[1].traceEntry),
    );

    // still scrolls when auto scroll is off
    spy.calls.reset();
    timestampSpy.calls.reset();
    await toggleAutoScroll();
    await dom.findAndClick('.go-to-last-entry');
    expect(spy).toHaveBeenCalledOnceWith(1);
    expect(timestampSpy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(component.entries()[1].traceEntry),
    );
  });

  it('does not show time controls if flags not set', async () => {
    dom.setComponentInput('showTraceEntryTimes', true);
    dom.setComponentInput('showTimeControlsInHeader', false);
    dom.setComponentInput('showTimeControlsInMenu', false);
    await dom.whenStable();
    expect(dom.find('.time-controls')).toBeUndefined();
    expect(dom.find('.time-controls-trigger')).toBeUndefined();
  });

  it('shows time controls in header', async () => {
    dom.setComponentInput('showTraceEntryTimes', false);
    dom.setComponentInput('showTimeControlsInHeader', true);
    dom.setComponentInput('showTimeControlsInMenu', true);
    await dom.whenStable();
    expect(dom.find('.time-controls')).toBeDefined();
    expect(dom.find('.time-controls-trigger')).toBeUndefined();
  });

  it('shows time controls menu with trace times not present', async () => {
    dom.setComponentInput('showTraceEntryTimes', false);
    dom.setComponentInput('showTimeControlsInHeader', false);
    dom.setComponentInput('showTimeControlsInMenu', true);
    dom.setComponentInput('headers', [new LogHeader(testColumn1)]);
    await dom.whenStable();
    await dom.whenRenderingDone();
    await checkTimeControlsMenu();
  });

  it('shows time controls menu with trace times present', async () => {
    dom.setComponentInput('showTraceEntryTimes', true);
    dom.setComponentInput('showTimeControlsInHeader', false);
    dom.setComponentInput('showTimeControlsInMenu', true);
    dom.setComponentInput('headers', [new LogHeader(testColumn1)]);
    await dom.whenStable();
    await dom.whenRenderingDone();
    await checkTimeControlsMenu();
  });

  it('applies select filter correctly', async () => {
    const allEntries = component.entries().slice();
    spyOn(component.logFilterChange, 'emit').and.callFake(
      (detail: LogFilterChangeDetail) => {
        if (detail.value.length === 0) {
          dom.setComponentInput('entries', allEntries);
          return;
        }
        dom.setComponentInput(
          'entries',
          allEntries.filter((entry) => {
            const entryValue = assertDefined(
              entry.fields.find((f) => f.spec === detail.header.spec),
            ).value.toString();
            if (Array.isArray(detail.value)) {
              return detail.value.includes(entryValue);
            }
            return entryValue.includes(detail.value);
          }),
        );
      },
    );
    expect(dom.findAll('.entry').length).toBe(2);
    await dom.openMatSelect();

    const firstOption = dom.getMatSelectPanel().get('mat-option');
    await firstOption.click();
    expect(dom.findAll('.entry').length).toBe(1);

    await firstOption.click();
    expect(dom.findAll('.entry').length).toBe(2);
  });

  it('applies text filter correctly', async () => {
    const allEntries = component.entries().slice();
    spyOn(component.logTextFilterChange, 'emit').and.callFake(
      (detail: LogTextFilterChangeDetail) => {
        if (detail.filter.filterString.length === 0) {
          dom.setComponentInput('entries', allEntries);
          return;
        }
        dom.setComponentInput(
          'entries',
          allEntries.filter((entry) => {
            const entryValue = assertDefined(
              entry.fields.find((f) => f.spec === detail.header.spec),
            ).value.toString();
            return entryValue.includes(detail.filter.filterString);
          }),
        );
      },
    );
    expect(dom.findAll('.entry').length).toBe(2);

    const inputEl = dom.get('.headers input');

    await inputEl.dispatchInput('123');
    expect(dom.findAll('.entry').length).toBe(2);

    await inputEl.dispatchInput('1234');
    expect(dom.findAll('.entry').length).toBe(1);

    await inputEl.dispatchInput('12345');
    expect(dom.findAll('.entry').length).toBe(0);

    await inputEl.dispatchInput('');
    expect(dom.findAll('.entry').length).toBe(2);
  });

  it('emits event on arrow key press', async () => {
    const arrowDownSpy = spyOn(component.arrowDownPress, 'emit');
    const arrowUpSpy = spyOn(component.arrowUpPress, 'emit');

    await dom.keydownArrowUp(true);
    expect(arrowUpSpy).toHaveBeenCalledOnceWith();

    await dom.keydownArrowDown(true);
    expect(arrowDownSpy).toHaveBeenCalledOnceWith();

    await dom.keydownArrowUp(true);
    expect(arrowUpSpy).toHaveBeenCalledTimes(2);

    await dom.keydownArrowDown(true);
    expect(arrowDownSpy).toHaveBeenCalledTimes(2);
  });

  it('propagates entry on trace entry timestamp click and does not scroll to same index', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    const logTimestampButton = dom.findAll('.entry .time.cell .time-button')[1];
    await checkEntryPropagatedOnTimestampClick(logTimestampButton);

    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('propagates entry on timestamp click with propagateEntryTimestamp set and does not scroll to same index', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    const logTimestampButton = dom.findAll(
      `.${testColumn3.cssClass} button`,
    )[1];
    await checkEntryPropagatedOnTimestampClick(logTimestampButton);

    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('propagates timestamp on raw timestamp click', async () => {
    const spy = spyOn(component.timestampClick, 'emit');
    await dom.findAndClick(`.${testColumn3.cssClass} button`);
    expect(spy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(undefined, makeElapsedTimestamp(BigInt(2))),
    );
  });

  it('does not show button for propagateEntryTimestamp field if entry timestamp invalid', async () => {
    expect(dom.findAll(`.${testColumn3.cssClass} .time-button`).length).toEqual(
      2,
    );
    const entries = [...component.entries()];
    const entryCopy = new LogEntry(
      entries[1].traceEntry,
      entries[1].fields,
      entries[1].getPropertiesTree,
    );
    spyOn(entryCopy.traceEntry, 'hasValidTimestamp').and.returnValue(false);
    entries[1] = entryCopy;
    dom.setComponentInput('entries', entries);
    await dom.whenStable();
    await dom.whenRenderingDone();
    expect(dom.findAll(`.${testColumn3.cssClass} .time-button`).length).toEqual(
      1,
    );
  });

  it('changes css class on entry click and does not scroll', async () => {
    spyOn(component.logEntryClick, 'emit').and.callFake((index: number) => {
      dom.setComponentInput('selectedIndex', index);
    });
    const entry = dom.get('.entry[item-id="1"]');
    entry.checkClassName('selected', false);
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    await entry.click();
    expect(spy).not.toHaveBeenCalled();
    entry.checkClassName('selected', true);
  });

  it('applies current css class to trace entry time cell of entry', async () => {
    dom.setComponentInput('currentIndex', 1);
    await dom.whenStable();
    const timeCell = dom.get('.entry[item-id="1"] .time.cell');
    timeCell.checkClassName('current', true);
  });

  it('applies current css class to first cell of entry when trace times not shown', async () => {
    dom.setComponentInput('showTraceEntryTimes', false);
    dom.setComponentInput('currentIndex', 1);
    await dom.whenStable();
    const firstFieldCell = dom.get('.entry[item-id="1"] .cell');
    firstFieldCell.checkClassName('current', true);
  });

  it('shows placeholder text', async () => {
    expect(dom.find('.placeholder-text')).toBeUndefined();
    dom.setComponentInput('entries', []);
    await dom.whenStable();
    expect(dom.find('.placeholder-text')).toBeDefined();
    dom.setComponentInput('isFetchingData', true);
    await dom.whenStable();
    expect(dom.find('.placeholder-text')).toBeUndefined();
  });

  it('shows fetching data message', async () => {
    expect(dom.find('.fetching-data')).toBeUndefined();
    dom.setComponentInput('isFetchingData', true);
    await dom.whenStable();
    expect(dom.find('.fetching-data')).toBeDefined();
  });

  it('formats timestamp without date unless multiple dates present', async () => {
    const spy = spyOn(component, 'areMultipleDatesPresent').and.returnValue(
      true,
    );
    await dom.markForCheckAndWaitStable();
    const entry = dom.get('.scroll .entry');
    entry.get('.time').checkTextExact('1ns');
    entry.get('.test-3').checkTextExact('2ns');

    await setComponentInputData(false);
    entry.get('.time').checkTextExact('1970-01-01, 00:00:00.000');
    entry.get('.test-3').checkTextExact('1970-01-01, 00:00:00.000');

    spy.and.returnValue(false);
    await setComponentInputData(false);
    entry.get('.time').checkTextExact('00:00:00.000');
    entry.get('.test-3').checkTextExact('00:00:00.000');
  });

  it('shows copy button for spec that can be copied', async () => {
    const entry = dom.get('.scroll .entry .test-2');
    expect(entry.find('.copy-button')).toBeUndefined();
    const entries = [...component.entries()];
    const fieldsCopy: LogField[] = [...entries[0].fields];
    fieldsCopy[1] = new LogField(
      {
        ...fieldsCopy[1].spec,
        canCopy: true,
      },
      fieldsCopy[1].value,
      fieldsCopy[1].icon,
      fieldsCopy[1].iconColor,
      fieldsCopy[1].propagateEntryTimestamp,
      fieldsCopy[1].tooltip,
    );
    const entryCopy = new LogEntry(
      entries[0].traceEntry,
      fieldsCopy,
      entries[0].getPropertiesTree,
    );
    entries[0] = entryCopy;

    dom.setComponentInput('entries', entries);
    await dom.whenStable();
    await dom.whenRenderingDone();
    await entry.findAndClick('.copy-button');
    expect(mockCopyText).toHaveBeenCalledOnceWith('123');
  });

  it('propagates selected entry on keydown enter event', async () => {
    const spy = spyOn(component.timestampClick, 'emit');
    const keydownEnter = new KeyboardEvent('keydown', {
      key: KeyboardEventKey.ENTER,
    });

    dom.setComponentInput('selectedIndex', undefined);
    await dom.whenStable();
    await dom.dispatchEventInDocument(keydownEnter);
    expect(spy).not.toHaveBeenCalled();

    dom.setComponentInput('selectedIndex', 1);
    await dom.whenStable();
    await dom.dispatchEventInDocument(keydownEnter);
    expect(spy).toHaveBeenCalledOnceWith(
      new TimestampClickDetail(component.entries()[1].traceEntry),
    );
  });

  it('checks scroll viewport size if flag set', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'checkViewportSize');

    dom.setComponentInput('checkScrollViewportCount', 1);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);

    dom.setComponentInput('checkScrollViewportCount', 0);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('scrolls to scrollToIndex - 1', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledOnceWith(0);
  });

  it('does not scroll if auto scroll is off', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    await toggleAutoScroll();
    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('does not re-scroll if entries signal updates without scrollToIndex changing', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledOnceWith(0);

    spy.calls.reset();
    dom.setComponentInput('entries', [...component.entries()]);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('scrolls again if scrollToIndex changes to a new index', async () => {
    const spy = spyOn(component.virtualScrollViewport(), 'scrollToIndex');
    dom.setComponentInput('scrollToIndex', 1);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledOnceWith(0);

    spy.calls.reset();
    dom.setComponentInput('scrollToIndex', 2);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledOnceWith(1);
  });

  it('copies formatted selected log on no text selection', async () => {
    await checkCopy(1, 1, 'formatted log', 0);
  });

  it('falls back to browser copy on single-cell text selection', async () => {
    spyOnBrowserSelection(1);
    await checkCopy(0, 0, '');
  });

  it('falls back to browser copy on text selection not intersecting cells', async () => {
    spyOnBrowserSelection(0);
    await checkCopy(0, 0, '');
  });

  it('copies formatted log on multi-cell selection', async () => {
    spyOnBrowserSelection(2);
    await checkCopy(1, 1, 'formatted log');
  });

  it('copies formatted logs on multi-row selection', async () => {
    spyOnBrowserSelection(10);
    await checkCopy(1, 1, 'formatted log\nformatted log');
  });

  it('tooltip message correctly set', async () => {
    await setTooltipInputData(tooltipMessage);
    const entry = dom.get('.field-value');
    await entry.checkTooltip(tooltipMessage);
  });

  it('tooltip message correctly undefined', async () => {
    await setTooltipInputData(undefined);
    const entry = dom.get('.field-value');
    await entry.checkTooltip(undefined);
  });

  it('only shows context menu for field in column that can be filtered by single option', async () => {
    const contextMenuTrigger = dom.get('.entry .test-3');
    await contextMenuTrigger.openContextMenu();
    expect(dom.findInDocument('.context-menu')).toBeUndefined();
  });

  it('shows disabled message in context menu if filter not found', async () => {
    const options = await openContextMenuAndGetOptions('.entry .test-2');
    expect(options.length).toBe(1);
    expect(options[0].getText()).toBe('Filter disabled for this column.');
  });

  it('shows disabled message in context menu if filter disabled', async () => {
    const filter = assertDefined(
      dom.findByDirective(SelectWithFilterComponent),
    );
    spyOn(filter, 'disabled').and.returnValue(true);
    const options = await openContextMenuAndGetOptions('.entry .test-1');
    expect(options.length).toBe(1);
    expect(options[0].getText()).toBe('Filter disabled for this column.');
  });

  it('shows correct options for setting filter values', async () => {
    const options = await openContextMenuAndGetOptions(
      '.entry[item-id="1"] .test-1',
    );
    expect(options.length).toBe(2);
    expect(options[0].getText()).toBe('Exclude all "filterMatch" entries');
    expect(options[1].getText()).toBe('Show only "filterMatch" entries');
  });

  it('excludes filter match value from context menu', async () => {
    const filter = dom.findByDirective(SelectWithFilterComponent);
    const option = (await openContextMenuAndGetOptions('.entry .test-1'))[0];
    expect(option.getText()).toBe('Exclude all "Test tag 1" entries');
    await option.click();
    expect(filter?.value()).toEqual(['Test tag 2']);
  });

  it('sets filter match value from context menu', async () => {
    const filter = dom.findByDirective(SelectWithFilterComponent);
    const option = (
      await openContextMenuAndGetOptions('.entry[item-id="1"] .test-1')
    )[1];
    expect(option.getText()).toBe('Show only "filterMatch" entries');
    await option.click();
    expect(filter?.value()).toEqual(['filterMatch']);
  });

  it('sets filter match value for correct filter', async () => {
    const filters = dom.findAllByDirective(SelectWithFilterComponent);
    expect(filters.length).toBe(2);
    const [filterCol1, filterCol4] = filters;
    expect(filterCol1.label()).toBe('test1');
    expect(filterCol4.label()).toBe('test4');
    expect(filterCol1.value()).toEqual([]);
    expect(filterCol4.value()).toEqual([]);

    const option = (await openContextMenuAndGetOptions('.entry .test-4'))[0];
    expect(option.getText()).toBe('Exclude all "Test prop 1" entries');
    await option.click();
    expect(filterCol1.value()).toEqual([]);
    expect(filterCol4.value()).toEqual(['Test prop 2']);
  });

  it('allows search from search box', async () => {
    const searchBox = assertDefined(dom.findByDirective(SearchBoxComponent));
    expect(searchBox.canSearch()).toBeTrue();
    expect(searchBox.multipleMatches()).toBeFalse();

    dom.setComponentInput('searchMatches', [1, 2]);
    await dom.whenStable();
    expect(searchBox.multipleMatches()).toBeTrue();

    const arrowDownSpy = spyOn(component.arrowDownPress, 'emit');
    const arrowUpSpy = spyOn(component.arrowUpPress, 'emit');

    searchBox.goToPreviousMatch.emit();
    await dom.whenStable();
    expect(arrowUpSpy).toHaveBeenCalledTimes(1);

    searchBox.goToNextMatch.emit();
    await dom.whenStable();
    expect(arrowDownSpy).toHaveBeenCalledTimes(1);
  });

  it('only shows column header context menu if showColumnOptions is set', async () => {
    dom.setComponentInput('showColumnOptions', false);
    await dom.whenStable();
    const header = dom.get('.headers .test-1');
    await header.openContextMenu();
    expect(dom.findInDocument('.context-menu')).toBeUndefined();

    dom.setComponentInput('showColumnOptions', true);
    await dom.whenStable();
    await header.openContextMenu();
    expect(dom.findInDocument('.context-menu')).toBeDefined();
  });

  it('emits outputs when context menu options are clicked', async () => {
    dom.setComponentInput('showColumnOptions', true);
    await dom.whenStable();
    const tsSpy = spyOn(component.toggleValuesAsTimestamps, 'emit');
    const traceTsSpy = spyOn(component.toggleValuesAsTraceTimestamps, 'emit');

    let options = await openContextMenuAndGetOptions('.headers .test-1');
    await options[0].click();
    expect(tsSpy).toHaveBeenCalledOnceWith(component.headers()[0]);

    options = await openContextMenuAndGetOptions('.headers .test-1');
    await options[1].click();
    expect(traceTsSpy).toHaveBeenCalledOnceWith(component.headers()[0]);
  });

  async function setTooltipInputData(message: string | undefined) {
    const entryTime = makeElapsedTimestamp(BigInt(1));

    const fields: LogField[] = [
      new LogField(
        testColumn1,
        'Test tag 1',
        undefined,
        undefined,
        undefined,
        message,
      ),
    ];

    const trace = new TraceBuilder<PropertyTreeNode>()
      .setTimestamps([entryTime, entryTime])
      .build();

    const entry = new LogEntry(trace.getEntry(0), fields);

    const headers = [
      new LogHeader(
        testColumn1,
        new LogSelectFilter(['Test tag 1', 'Test tag 2']),
      ),
    ];

    dom.setComponentInput('entries', [entry]);
    dom.setComponentInput('headers', headers);
    dom.setComponentInput('selectedIndex', 0);
    await dom.whenStable();
  }

  async function setComponentInputData(elapsed = true) {
    let entryTime: Timestamp;
    let fieldTime: Timestamp;
    if (elapsed) {
      entryTime = makeElapsedTimestamp(BigInt(1));
      fieldTime = makeElapsedTimestamp(BigInt(2));
    } else {
      entryTime = makeRealTimestamp(BigInt(1));
      fieldTime = makeRealTimestamp(BigInt(2));
    }

    const fields1: LogField[] = [
      new LogField(testColumn1, 'Test tag 1'),
      new LogField(testColumn2, 123),
      new LogField(testColumn3, fieldTime),
      new LogField(testColumn4, 'Test prop 1'),
    ];
    const fields2 = [
      new MockLogField(testColumn1, 'Test tag 2'),
      new LogField(testColumn2, 1234),
      new LogField(testColumn3, 'N/A', undefined, undefined, true),
      new LogField(testColumn4, 'Test prop 2'),
    ];

    const trace = new TraceBuilder<PropertyTreeNode>()
      .setTimestamps([entryTime, entryTime])
      .build();

    const entry1 = new LogEntry(trace.getEntry(0), fields1);
    const entry2 = new LogEntry(trace.getEntry(1), fields2);

    const entries = [entry1, entry2];

    const headers = [
      new LogHeader(
        testColumn1,
        new LogSelectFilter(['Test tag 1', 'Test tag 2']),
      ),
      new LogHeader(testColumn2, new LogTextFilter(new TextFilter())),
      new LogHeader(testColumn3),
      new LogHeader(
        testColumn4,
        new LogSelectFilter(['Test prop 1', 'Test prop 2']),
      ),
    ];

    dom.setComponentInput('entries', entries);
    dom.setComponentInput('headers', headers);
    dom.setComponentInput('selectedIndex', 0);
    await dom.whenStable();
  }

  async function checkEntryPropagatedOnTimestampClick(
    button: DOMTestHelper<LogComponent>,
  ) {
    const spy = spyOn(component.timestampClick, 'emit');
    await button.click();
    expect(spy).toHaveBeenCalledTimes(1);
  }

  async function openContextMenuAndGetOptions(trigger: string) {
    const contextMenuTrigger = dom.get(trigger);
    await contextMenuTrigger.openContextMenu();
    return dom.getInDocument('.context-menu').findAll('.context-menu-item');
  }

  async function toggleAutoScroll() {
    await dom.findAndClick('.toggle-auto-scroll');
  }

  async function checkCopy(
    preventDefaultCalls: number,
    stopPropagationCalls: number,
    expectedText: string,
    selectedIndex?: number,
  ) {
    const onDocumentCopySpy = spyOn(
      component,
      'onDocumentCopy',
    ).and.callThrough();

    const entries = component.entries().map((e) => {
      return {
        traceEntry: e.traceEntry,
        fields: e.fields,
        getPropertiesTree: e.getPropertiesTree,
        formatForClipboard: (_: boolean) => 'formatted log',
      };
    });

    dom.setComponentInput('entries', entries);
    dom.setComponentInput('selectedIndex', selectedIndex);
    await dom.whenStable();

    const copyEvent = new ClipboardEvent('copy', {
      bubbles: true,
      composed: true,
      clipboardData: new DataTransfer(),
    });

    const preventDefaultSpy = spyOn(copyEvent, 'preventDefault');
    const stopPropagationSpy = spyOn(copyEvent, 'stopPropagation');

    const entry = await dom.findAndClick('.go-to-first-entry');
    await entry.dispatchEvent(copyEvent);

    expect(onDocumentCopySpy).toHaveBeenCalledTimes(1);
    expect(preventDefaultSpy).toHaveBeenCalledTimes(preventDefaultCalls);
    expect(stopPropagationSpy).toHaveBeenCalledTimes(stopPropagationCalls);

    expect(copyEvent.clipboardData?.getData('text/plain')).toEqual(
      expectedText,
    );
  }

  async function checkTimeControlsMenu() {
    expect(dom.find('.time-controls')).toBeUndefined();
    const trigger = dom.get('.time-controls-trigger');
    await trigger.dispatchEvent(new MouseEvent('mouseenter'), true);
    await dom.whenRenderingDone();

    const menu = dom.getInDocument('.context-menu');
    expect(menu.find('.time-controls')).toBeDefined();
    await menu.dispatchEvent(new MouseEvent('mouseleave'));
    await dom.whenRenderingDone();
    expect(dom.findInDocument('.time-controls')).toBeUndefined();
  }

  function spyOnBrowserSelection(limit: number) {
    const rangeSpy = jasmine.createSpyObj('Range', ['intersectsNode']);
    rangeSpy.startContainer = dom.getHTMLElement();

    const intersectedCells = new Set<HTMLElement>();
    const allCells = dom.findAll('.entry .cell');
    for (let i = 0; i < Math.min(limit, allCells.length); i++) {
      intersectedCells.add(allCells[i].getHTMLElement());
    }

    rangeSpy.intersectsNode.and.callFake((node: HTMLElement) => {
      if (node.classList?.contains('entry')) {
        const cells = Array.from(node.querySelectorAll<HTMLElement>('.cell'));
        return cells.some((cell) => intersectedCells.has(cell));
      }
      if (node.classList?.contains('cell')) {
        return intersectedCells.has(node);
      }
      return false;
    });

    const selectionSpy = jasmine.createSpyObj('Selection', ['getRangeAt']);
    selectionSpy.rangeCount = 1;
    selectionSpy.getRangeAt.and.returnValue(rangeSpy);
    spyOn(window, 'getSelection').and.returnValue(selectionSpy);
  }
});

class MockLogField extends LogField {
  override getFilterValueMatch(): string {
    return 'filterMatch';
  }
}

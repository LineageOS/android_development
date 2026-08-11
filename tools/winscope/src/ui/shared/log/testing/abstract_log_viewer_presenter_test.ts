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
import {makeRealTimestamp} from '@common/time/testing/test_helpers';
import {Timer} from '@common/time/timer';
import {Downloader} from '@compat/download';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {setNumRowsSpyQueryResult} from '@trace_processor/testing/test_utils';
import {TraceProcessorProxy} from '@trace_processor/trace_processor';
import {ExportToCsvRequest} from '@ui/shared/events/misc_events';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter, LogTextFilter} from '@ui/shared/log/log_filters';
import {LogHeader, UiDataLog} from '@ui/shared/log/ui_data_log';

/**
 * An abstract class for abstract log viewer presenter test.
 */
export abstract class AbstractLogViewerPresenterTest<UiData extends UiDataLog> {
  execute() {
    let originalTimeout: number;
    beforeAll(() => {
      originalTimeout = jasmine.DEFAULT_TIMEOUT_INTERVAL;
      jasmine.DEFAULT_TIMEOUT_INTERVAL = 30000;
    }, 30000);

    afterAll(() => {
      jasmine.DEFAULT_TIMEOUT_INTERVAL = originalTimeout;
    });

    describe('Common tests', () => {
      let uiData: UiData;
      let presenter: AbstractLogViewerPresenter<UiData, object>;

      beforeAll(async () => {
        await this.setUpTestEnvironment();
      }, 30000);

      beforeEach(async () => {
        jasmine.addCustomEqualityTester(filterEqualityTester);
        presenter = await this.createPresenter((newData) => {
          uiData = newData;
        });
        await new Timer().wait(() => !uiData.isFetchingData);
        if (this.resetTestEnvironment) {
          this.resetTestEnvironment();
        }
      });

      it('creates new object reference on notifyViewChanged so Angular OnPush detects changes', () => {
        let notifiedUiData: UiData | undefined;
        presenter.notifyViewChanged();
        notifiedUiData = uiData;
        presenter.notifyViewChanged();
        expect(uiData).not.toBe(notifiedUiData);
      });

      it('is robust to empty trace', async () => {
        const presenter = await this.createPresenterWithEmptyTrace(
          (newData: UiData) => (uiData = newData),
        );
        spyOn(TraceProcessorProxy.prototype, 'query').and.returnValue(
          Promise.resolve(setNumRowsSpyQueryResult(0)),
        );
        await presenter.onAppEvent(
          TracePositionUpdate.fromTimestamp(makeRealTimestamp(0n)),
        );
        await new Timer().wait(() => !uiData.isFetchingData);
        for (const [index, expectedHeader] of this.expectedHeaders.entries()) {
          const header = uiData.headers[index];
          expect(header.spec).toEqual(expectedHeader.header.spec);
          if (expectedHeader.options) {
            expect((header.filter as LogSelectFilter)?.options).toEqual([]);
          }
        }
        if (this.executePropertiesChecksForEmptyTrace) {
          this.executePropertiesChecksForEmptyTrace(uiData);
        }
      });

      it('processes trace position updates', async () => {
        await assertDefined(presenter).onAppEvent(
          assertDefined(this.getPositionUpdate()),
        );
        await new Timer().wait(() => !uiData.isFetchingData);
        for (const [index, expectedHeader] of this.expectedHeaders.entries()) {
          const header = uiData.headers[index];
          expect(header).toEqual(expectedHeader.header);
          if (expectedHeader.options) {
            const options = (header.filter as LogSelectFilter).options;
            const expectedOptions = expectedHeader.options;
            expect(options.length).toEqual(
              expectedHeader.totalOptions ?? expectedOptions.length,
            );
            expect(options.slice(0, expectedOptions.length)).toEqual(
              expectedOptions,
            );
          }
        }
        if (this.executePropertiesChecksAfterPositionUpdate) {
          this.executePropertiesChecksAfterPositionUpdate(uiData);
        }
      });

      it('sorts filter options according to sorter', async () => {
        if (!this.getExpectedSortedOptions) {
          return;
        }

        await assertDefined(presenter).onAppEvent(
          assertDefined(this.getPositionUpdate()),
        );
        await new Timer().wait(() => !uiData.isFetchingData);

        const expected = this.getExpectedSortedOptions();
        const header = uiData.headers.find(
          (h) => h.spec.name === expected.column,
        );
        const filter = header?.filter as LogSelectFilter | undefined;
        expect(filter?.options).toEqual(expected.options);
      });

      it('handles export to csv request', async () => {
        await assertDefined(presenter).onAppEvent(
          assertDefined(this.getPositionUpdate()),
        );
        await new Timer().wait(() => !uiData.isFetchingData);

        const downloadSpy = spyOn(
          Downloader.prototype,
          'downloadCsv',
        ).and.returnValue(Promise.resolve());
        // the event trace type does not matter, it is only used for event
        // propagation to the correct presenter
        await presenter.onAppEvent(
          new ExportToCsvRequest(TraceType.TEST_TRACE_STRING),
        );
        expect(downloadSpy).toHaveBeenCalledOnceWith(
          jasmine.any(String),
          jasmine.stringMatching(/\.csv$/),
        );
      });
    });

    function filterEqualityTester(
      first: unknown,
      second: unknown,
    ): boolean | undefined {
      if (first instanceof LogTextFilter && second instanceof LogTextFilter) {
        return (
          first.textFilter.filterString === second.textFilter.filterString &&
          first.textFilter.flags.length === second.textFilter.flags.length &&
          first.textFilter.flags.every(
            (flag, index) => flag === second.textFilter.flags[index],
          )
        );
      }
      if (
        first instanceof LogSelectFilter &&
        second instanceof LogSelectFilter
      ) {
        return (
          first.options.length === second.options.length &&
          first.shouldFilterBySubstring === second.shouldFilterBySubstring
        );
      }
      return undefined;
    }

    if (this.executeSpecializedTests) {
      this.executeSpecializedTests();
    }
  }

  abstract readonly expectedHeaders: Array<{
    header: LogHeader;
    options?: string[];
    totalOptions?: number;
  }>;

  abstract setUpTestEnvironment(): Promise<void>;
  abstract createPresenter(
    callback: NotifyLogViewCallbackType<UiData>,
  ): Promise<AbstractLogViewerPresenter<UiData, object>>;
  abstract createPresenterWithEmptyTrace(
    callback: NotifyLogViewCallbackType<UiData>,
  ): Promise<AbstractLogViewerPresenter<UiData, object>>;
  abstract getPositionUpdate(): TracePositionUpdate;

  getExpectedSortedOptions?(): {column: string; options: string[]};

  resetTestEnvironment?(): void;
  executePropertiesChecksForEmptyTrace?(uiData: UiDataLog): void;
  executePropertiesChecksAfterPositionUpdate?(uiData: UiDataLog): void;
  executeSpecializedTests?(): void;
}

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
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {makeRealTimestamp, makeZeroTimestamp,} from '@common/time/testing/test_helpers';
import {Timestamp} from '@common/time/time';
import {Timer} from '@common/time/timer';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {makeEmptyTrace} from '@trace_api/testing/trace_test_helpers';
import {Trace} from '@trace_api/trace';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {QueryResult, RowIterator} from '@trace_processor/query_result';
import {makeSearchTraceSpies} from '@trace_processor/testing/test_utils';
import {NotifyLogViewCallbackType} from '@ui/shared/log/abstract_log_viewer_presenter';
import {AbstractLogViewerPresenterTest} from '@ui/shared/log/testing/abstract_log_viewer_presenter_test';
import {LogField, LogFieldValue, LogHeader} from '@ui/shared/log/ui_data_log';

import {SearchResultPresenter} from './search_result_presenter';
import {SearchResult, SearchResultEntry} from './ui_data';

class SearchResultPresenterTest extends
    AbstractLogViewerPresenterTest<SearchResult> {
  override readonly expectedHeaders = [
    {
      header: new LogHeader({
        name: 'ts',
        cssClass: 'search-result',
      }),
    },
    {
      header: new LogHeader({
        name: 'ts_other',
        cssClass: 'search-result',
      }),
    },
    {
      header: new LogHeader({
        name: 'property',
        cssClass: 'search-result',
      }),
    },
    {
      header: new LogHeader({
        name: 'value',
        cssClass: 'search-result',
      }),
    },
    {
      header: new LogHeader({
        name: 'some_time_ns',
        cssClass: 'search-result',
      }),
    },
  ];
  private trace: Trace<QueryResult>|undefined;
  private positionUpdate: TracePositionUpdate|undefined;
  private spyIter: jasmine.SpyObj<RowIterator>|undefined;

  override async setUpTestEnvironment(): Promise<void> {
    const time100 = makeRealTimestamp(100n);
    const queryResult = this.setQuerySpiesAndGetQueryResult(time100);
    this.trace = new TraceBuilder<QueryResult>()
                     .setEntries([queryResult])
                     .setTimestamps([time100])
                     .setType(TraceType.SEARCH)
                     .build();
    this.positionUpdate = TracePositionUpdate.fromTraceEntry(
        this.trace.getEntry(0),
    );
  }

  override resetTestEnvironment() {
    assertDefined(this.spyIter).valid.and.returnValue(true);
  }

  override async createPresenterWithEmptyTrace(
      callback: NotifyLogViewCallbackType<SearchResult>,
      ): Promise<SearchResultPresenter> {
    const time100 = makeRealTimestamp(100n);
    const [queryResult] = makeSearchTraceSpies(time100, {
      value: 123,
      some_time_ns: 321n,
    });
    const trace = makeEmptyTrace<QueryResult>(TraceType.SEARCH);
    return new SearchResultPresenter(
        trace,
        new InMemoryStorage(),
        callback,
        (valueNs: bigint) => makeRealTimestamp(valueNs),
        queryResult,
        'ts',
    );
  }

  override async createPresenter(
      callback: NotifyLogViewCallbackType<SearchResult>,
      trace = assertDefined(this.trace),
      positionUpdate?: TracePositionUpdate,
      tsColumn = 'ts',
      ): Promise<SearchResultPresenter> {
    const presenter = new SearchResultPresenter(
        trace,
        new InMemoryStorage(),
        callback,
        (valueNs: bigint) => makeRealTimestamp(valueNs),
        await trace.getEntry(0).getValue(),
        tsColumn,
    );
    if (positionUpdate) {
      await presenter.onAppEvent(positionUpdate);  // trigger initialization
    }
    return presenter;
  }

  override getPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.positionUpdate);
  }

  override executePropertiesChecksAfterPositionUpdate(result: SearchResult) {
    const firstEntry = assertDefined(this.trace).getEntry(0);
    expect(result.entries).toEqual([
      new SearchResultEntry(
          firstEntry,
          [
            new LogField(
                this.expectedHeaders[0].header.spec,
                firstEntry.getTimestamp(),
                ),
            new LogField(
                this.expectedHeaders[1].header.spec,
                makeRealTimestamp(200n),  // converts column that starts with
                                          // 'ts' to Timestamp
                ),
            new LogField(this.expectedHeaders[2].header.spec, 'test_property'),
            new LogField(this.expectedHeaders[3].header.spec, 123),
            new LogField(
                this.expectedHeaders[4].header.spec,
                makeRealTimestamp(321n),  // converts column that ends with
                                          // 'time_ns' to Timestamp
                ),
          ],
          ),
    ]);
  }

  override executeSpecializedTests() {
    describe('Specialized tests', () => {
      let result: SearchResult;

      it('does not convert \'ts\' column value to timestamp if entry timestamp is not valid',
         async () => {
           const time0 = makeZeroTimestamp();
           const [spyQueryResult, _] = makeSearchTraceSpies(time0);
           const trace = new TraceBuilder<QueryResult>()
                             .setEntries([spyQueryResult])
                             .setTimestamps([time0])
                             .setType(TraceType.SEARCH)
                             .build();
           await this.createPresenter(
               (newResult) => {
                 result = newResult;
               },
               trace,
               TracePositionUpdate.fromTraceEntry(trace.getEntry(0)),
           );
           expect(getColumnValue(getHeader('ts'))).toBe(0);
         });

      it('converts columns that match custom timestamp column to timestamps',
         async () => {
           const time123 = makeRealTimestamp(123n);
           const queryResult = this.setQuerySpiesAndGetQueryResult(time123);
           const {trace} = makeTrace(
               queryResult,
               assertDefined(this.spyIter),
               time123,
           );
           await this.createPresenter(
               (newResult) => {
                 result = newResult;
               },
               trace,
               TracePositionUpdate.fromTraceEntry(trace.getEntry(0)),
               'value',
           );
           expect(getColumnValue(getHeader('value'))).toEqual(time123);
         });

      it('toggles values as timestamps', async () => {
        const time100 = makeRealTimestamp(100n);
        const queryResult = this.setQuerySpiesAndGetQueryResult(time100);
        const {trace, setIsValid} = makeTrace(
            queryResult,
            assertDefined(this.spyIter),
            time100,
        );
        const presenter = await this.createPresenter(
            (newResult) => {
              result = newResult;
            },
            trace,
            TracePositionUpdate.fromTraceEntry(trace.getEntry(0)),
            'ts',
        );
        expect(getColumnValue(getHeader('value'))).toEqual(123);

        const valueHeader = getHeader('value');

        setIsValid(true);
        await presenter.onToggleValuesAsTimestamps(valueHeader);
        expect(getColumnValue(valueHeader)).toEqual(makeRealTimestamp(123n));

        setIsValid(true);
        await presenter.onToggleValuesAsTimestamps(valueHeader);
        expect(getColumnValue(valueHeader)).toEqual(123);
      });

      function makeTrace(
          queryResult: QueryResult,
          spyIter: jasmine.SpyObj<RowIterator>,
          time: Timestamp,
          ): {trace: Trace<QueryResult>; setIsValid: (v: boolean) => void} {
        let isValid = true;
        spyIter.valid.and.callFake(() => isValid);
        spyIter.next.and.callFake(() => {
          isValid = false;
        });
        const trace = new TraceBuilder<QueryResult>()
                          .setEntries([queryResult])
                          .setTimestamps([time])
                          .setType(TraceType.SEARCH)
                          .build();
        const setIsValid = (v: boolean) => {
          isValid = v;
        };
        return {trace, setIsValid};
      }

      function getHeader(name: string): LogHeader {
        return assertDefined(result.headers.find((h) => h.spec.name === name));
      }

      function getColumnValue(header: LogHeader): LogFieldValue|undefined {
        const fields = result.entries[0].fields;
        return fields.find((f) => f.spec.name === header.spec.name)?.value;
      }

      describe('value conversions', () => {
        let presenter: SearchResultPresenter;

        beforeAll(async () => {
          await this.setUpTestEnvironment();
        });

        beforeEach(async () => {
          presenter = await this.createPresenter((newResult) => {
            result = newResult;
          }, undefined);
          this.resetTestEnvironment();
        });

        it('converts \'value\' column string value to timestamp if \'property\' value ends in \'time_ns\'',
           async () => {
             this.spyIter?.get.withArgs('property')
                 .and.returnValue('test_time_ns');
             this.spyIter?.get.withArgs('value').and.returnValue('123');
             await presenter.onAppEvent(
                 assertDefined(this.getPositionUpdate()));
             expect(result.entries[0].fields[2].value).toBe('test_time_ns');
             expect(result.entries[0].fields[3].value)
                 .toEqual(
                     makeRealTimestamp(123n),
                 );
           });

        it('converts value to \'NULL\' if null', async () => {
          this.spyIter?.get.withArgs('value').and.returnValue(null);
          await presenter.onAppEvent(assertDefined(this.getPositionUpdate()));
          expect(result.entries[0].fields[3].value).toBe('NULL');
        });

        it('converts value to number if bigint', async () => {
          this.spyIter?.get.withArgs('property')
              .and.returnValue('test_property');
          this.spyIter?.get.withArgs('value').and.returnValue(321n);
          await presenter.onAppEvent(assertDefined(this.getPositionUpdate()));
          expect(result.entries[0].fields[3].value).toBe(321);
        });

        it('converts value to \'[]\' if Uint8Array', async () => {
          this.spyIter?.get.withArgs('value').and.returnValue(new Uint8Array());
          await presenter.onAppEvent(assertDefined(this.getPositionUpdate()));
          expect(result.entries[0].fields[3].value).toBe('[]');
        });
      });

      describe('formatForClipboard', () => {
        beforeAll(async () => {
          await this.setUpTestEnvironment();
        });

        it('formats entries correctly with grid input', async () => {
          const grid = [
            [100n, 200000000n, 'test_property', 123, 321000000n],
            [100n, 200000000n, 'test\nproperty', 123, 321000000n],
            [100n, 200000000n, 'test\tproperty', 123, 321000000n],
            [100n, 200000000n, 'test"property', 123, 321000000n],
          ];

          const ts200 = makeRealTimestamp(200000000n).format(false);
          const ts321 = makeRealTimestamp(321000000n).format(false);

          const expectedOutputs = [
            (ts: string) => `${ts}\t${ts200}\ttest_property\t123\t${ts321}`,
            (ts: string) => `${ts}\t${ts200}\t"test\nproperty"\t123\t${ts321}`,
            (ts: string) => `${ts}\t${ts200}\t"test\tproperty"\t123\t${ts321}`,
            (ts: string) => `${ts}\t${ts200}\t"test""property"\t123\t${ts321}`,
          ];

          for (let i = 0; i < grid.length; i++) {
            const row = grid[i];

            let valid = true;
            const mockIter = {
              valid: () => valid,
              next: () => {
                valid = false;
              },
              get: (col: string) => {
                if (col === 'ts_other') return row[1];
                if (col === 'property') return row[2];
                if (col === 'value') return row[3];
                if (col === 'some_time_ns') return row[4];
                return null;
              },
            };

            const mockQueryResult = {
              columns: () =>
                  ['ts',
                   'ts_other',
                   'property',
                   'value',
                   'some_time_ns',
            ],
              iter: () => mockIter,
            } as unknown as QueryResult;

            let result: SearchResult|undefined;
            const localPresenter = new SearchResultPresenter(
                assertDefined(this.trace),
                new InMemoryStorage(),
                (newResult) => {
                  result = newResult;
                },
                (valueNs: bigint) => makeRealTimestamp(valueNs),
                mockQueryResult,
                'ts',
            );

            await localPresenter.onAppEvent(
                assertDefined(this.getPositionUpdate()),
            );
            await new Timer().wait(() => !assertDefined(result).isFetchingData);
            const entry = assertDefined(result).entries[0];
            const formatted = entry.formatForClipboard(false);

            const tsPart = entry.fields[0].format(false);
            const expected = expectedOutputs[i](tsPart);

            expect(formatted).toBe(expected);
          }
        });
      });
    });
  }

  private setQuerySpiesAndGetQueryResult(ts: Timestamp) {
    const [spyQueryResult, spyIter] = makeSearchTraceSpies(ts, {
      value: 123,
      some_time_ns: 321n,
    });
    this.spyIter = spyIter;
    return spyQueryResult;
  }
}

describe('SearchResultPresenterTest', () => {
  new SearchResultPresenterTest().execute();
});

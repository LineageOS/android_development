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

import {Analytics} from '@logging/analytics';
import {TRACE_INFO} from '@trace_api/trace_info';
import {Traces} from '@trace_api/traces';
import {TraceProcessorFactory} from '@trace_processor/trace_processor_factory';

import {SearchViewFactoryProtoLog} from './search_view_factory_protolog';
import {SearchViewFactorySf} from './search_view_factory_sf';
import {SearchViewFactoryTransactions} from './search_view_factory_transactions';
import {SearchViewFactoryTransitions} from './search_view_factory_transitions';
import {SearchViewFactoryVc} from './search_view_factory_vc';
import {SearchViewFactoryWm} from './search_view_factory_wm';

/**
 * A class for initializing trace search views.
 */
export class TraceSearchInitializer {
  static readonly FACTORIES = [
    SearchViewFactorySf,
    SearchViewFactoryTransactions,
    SearchViewFactoryTransitions,
    SearchViewFactoryVc,
    SearchViewFactoryProtoLog,
    SearchViewFactoryWm,
  ];

  static async createSearchViews(traces: Traces): Promise<string[]> {
    const traceProcessor = TraceProcessorFactory.getSingleInstance();

    const searchViews: string[] = [];
    for (const FactoryType of TraceSearchInitializer.FACTORIES) {
      const factory = new FactoryType(traceProcessor);
      if (traces.getTrace(factory.traceType)?.isPerfetto()) {
        const lastQueryStartTime = Date.now();
        const views = await factory.createSearchViews();
        const executionTimeMs = Date.now() - lastQueryStartTime;
        Analytics.TraceSearch.logInitializationTime(
            TRACE_INFO[factory.traceType].name,
            executionTimeMs,
        );
        searchViews.push(...views);
      }
    }
    return searchViews;
  }
}

/**
 * A list of all possible search views.
 */
export const SEARCH_VIEWS = [
  ...SearchViewFactorySf.getPossibleSearchViews(),
  ...SearchViewFactoryTransactions.getPossibleSearchViews(),
  ...SearchViewFactoryTransitions.getPossibleSearchViews(),
  ...SearchViewFactoryVc.getPossibleSearchViews(),
  ...SearchViewFactoryProtoLog.getPossibleSearchViews(),
  ...SearchViewFactoryWm.getPossibleSearchViews(),
];

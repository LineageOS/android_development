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
import {createPersistentStoreProxy} from '@common/store/persistent_store_proxy';
import {Store} from '@common/store/store';
import {Timestamp} from '@common/time/time';
import {TimeDuration} from '@common/time/time_duration';
import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {Trace} from '@trace_api/trace';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {LogEntry, LogField, LogHeader} from '@ui/shared/log/ui_data_log';
import {AddCrossTraceLinks} from '@ui/shared/operations/add_cross_trace_links';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';
import {
  CrossTraceLinkDef,
  PropertyNameCrossTraceLink,
} from '@ui/shared/viewers/cross_trace_link';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';

import {CujStatus, UiData} from './ui_data';

/**
 * A presenter for the Jank CUJs module.
 */
export class Presenter extends AbstractLogViewerPresenter<
  UiData,
  HierarchyTreeNode
> {
  private static readonly COLUMNS = {
    startTime: {
      name: 'Start Time',
      cssClass: 'start-time time',
    },
    endTime: {
      name: 'End Time',
      cssClass: 'end-time time',
    },
    type: {
      name: 'Type',
      cssClass: 'jank-cuj-type',
    },
    duration: {
      name: 'Duration',
      cssClass: 'duration right-align',
    },
    status: {
      name: 'Status',
      cssClass: 'status right-align',
    },
  };

  protected override logPresenter = new LogPresenter<
    LogEntry<HierarchyTreeNode>
  >();

  private readonly surfaceFlingerTrace?: Trace<HierarchyTreeNode>;
  private readonly layerIdToName = new Map<number, string>();

  constructor(
    trace: Trace<HierarchyTreeNode>,
    store: Store,
    notifyViewCallback: NotifyLogViewCallbackType<UiData>,
    traces: Traces = new Traces(),
  ) {
    super(trace, store, notifyViewCallback, UiData.createEmpty(), traces);
    this.surfaceFlingerTrace = traces.getTrace(TraceType.SURFACE_FLINGER);
    this.crossTraceResolver = new CrossTraceLinkResolver(
      this.crossTraceLinkDefs,
    );
    this.propertiesPresenter = new PropertiesPresenter(
      createPersistentStoreProxy<UserOptions>('jankCujsOpts', {}, store),
      new TextFilter(),
      [],
      [
        new AddCrossTraceLinks(this.crossTraceLinkDefs, this.traces, () => {
          const activeIndex =
            this.uiData.selectedIndex ?? this.uiData.currentIndex;
          if (activeIndex === undefined) {
            return undefined;
          }
          return this.uiData.entries[activeIndex]?.traceEntry.getTimestamp();
        }),
      ],
    );
  }

  protected override async initializeTraceSpecificData() {
    if (this.surfaceFlingerTrace) {
      const layersIdAndName = await this.surfaceFlingerTrace.customQuery(
        new SfLayersIdAndNameQuery(),
      );
      layersIdAndName.forEach((value) => {
        this.layerIdToName.set(value.id, value.name);
      });
    }
  }

  private get crossTraceLinkDefs(): CrossTraceLinkDef[] {
    return [
      new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        this.layerIdToName,
        (value) => this.layerIdToName.has(Number(value)),
      ),
    ];
  }

  protected override makeHeaders(): LogHeader[] {
    return [
      new LogHeader(Presenter.COLUMNS.startTime),
      new LogHeader(Presenter.COLUMNS.endTime),
      new LogHeader(Presenter.COLUMNS.type),
      new LogHeader(Presenter.COLUMNS.duration),
      new LogHeader(Presenter.COLUMNS.status),
    ];
  }

  protected override async makeUiDataEntries(): Promise<
    Array<LogEntry<HierarchyTreeNode>>
  > {
    const cujs: Array<LogEntry<HierarchyTreeNode>> = [];
    const entryNodes = await this.trace.getAllEntryValues();

    for (
      let traceIndex = 0;
      traceIndex < this.trace.lengthEntries;
      ++traceIndex
    ) {
      const cujNode = assertDefined(entryNodes[traceIndex]);
      const entry = assertDefined(this.trace.getEntry(traceIndex));

      const isCancelled: boolean =
        assertDefined(cujNode.getEagerPropertyByName('canceled')).getValue() ??
        false;
      let status: CujStatus;
      let statusIcon: string;
      let statusIconColor: string;
      if (isCancelled) {
        status = CujStatus.CANCELLED;
        statusIcon = 'close';
        statusIconColor = 'red';
      } else {
        status = CujStatus.EXECUTED;
        statusIcon = 'check';
        statusIconColor = 'green';
      }

      const startTs = entry.getTimestamp();
      const endTs = cujNode
        .getEagerPropertyByName('endTimestamp')
        ?.getValue<Timestamp>();

      let timeDiff: TimeDuration | undefined;
      if (startTs && endTs) {
        const timeDiffNs = endTs.minus(startTs.getValueNs()).getValueNs();
        timeDiff = new TimeDuration(timeDiffNs);
      }
      const duration = timeDiff?.format() ?? Presenter.VALUE_NA;

      const cujTypeNode = assertDefined(
        cujNode.getEagerPropertyByName('cujType'),
      );
      const cujType =
        cujTypeNode.formattedValue() ||
        cujTypeNode.getValue<string>() ||
        Presenter.VALUE_NA;

      const cujTag = cujNode
        .getEagerPropertyByName('cujTag')
        ?.getValue<string>();

      const displayedType = cujTag ? `${cujType} (${cujTag})` : cujType;

      const fields: LogField[] = [
        new LogField(
          Presenter.COLUMNS.startTime,
          startTs ?? Presenter.VALUE_NA,
        ),
        new LogField(Presenter.COLUMNS.endTime, endTs ?? Presenter.VALUE_NA),
        new LogField(Presenter.COLUMNS.type, displayedType),
        new LogField(Presenter.COLUMNS.duration, duration),
        new LogField(
          Presenter.COLUMNS.status,
          status,
          statusIcon,
          statusIconColor,
        ),
      ];
      cujs.push(
        new LogEntry(entry, fields, async () => {
          return await cujNode.getAllProperties();
        }),
      );
    }

    return cujs;
  }
}

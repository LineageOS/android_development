/*
 * Copyright (C) 2022 The Android Open Source Project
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
import {WinscopeEvent} from '@messaging/winscope_event';
import {FLAG_SEPARATOR} from '@trace/formatters';
import {TransactionColumnType} from '@trace/transactions/transaction_column_type';
import {TransactionType} from '@trace/transactions/transaction_type';
import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {Trace, TraceEntry} from '@trace_api/trace';
import {
  ActiveTraceChanged,
  TraceEntryMetadata,
  TracePositionUpdate,
} from '@trace_api/trace_events';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {LazyPropertiesStrategyType} from '@tree_node/properties_provider';
import {PropertyTreeNode, PropertyValue} from '@tree_node/property_tree_node';
import {TreeNode} from '@tree_node/tree_node';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogClickablePropertyBuilder} from '@ui/shared/log/log_clickable_property_builder';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {
  ClickableProperty,
  LogEntry,
  LogField,
  LogFieldValue,
  LogHeader,
} from '@ui/shared/log/ui_data_log';
import {AddCrossTraceLinks} from '@ui/shared/operations/add_cross_trace_links';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {
  makeShowDefaultsOption,
  UserOptions,
} from '@ui/shared/user_input/user_options';
import {
  CrossTraceLinkDef,
  PropertyNameCrossTraceLink,
} from '@ui/shared/viewers/cross_trace_link';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

import {UiData} from './ui_data';

/**
 * Presenter for the Transactions viewer.
 */
export class Presenter extends AbstractLogViewerPresenter<
  UiData,
  HierarchyTreeNode
> {
  private static readonly COLUMNS = {
    id: {
      name: 'TX ID',
      cssClass: 'transaction-id right-align',
      columnType: TransactionColumnType.TRANSACTION_ID,
      canFilterBySingleOption: true,
    },
    vsyncId: {
      name: 'VSYNC ID',
      cssClass: 'vsyncid right-align',
      columnType: TransactionColumnType.VSYNC_ID,
      canFilterBySingleOption: true,
    },
    pid: {
      name: 'PID',
      cssClass: 'pid right-align',
      columnType: TransactionColumnType.PID,
      canFilterBySingleOption: true,
    },
    uid: {
      name: 'UID',
      cssClass: 'uid right-align',
      columnType: TransactionColumnType.UID,
      canFilterBySingleOption: true,
    },
    process: {
      name: 'PROCESS',
      cssClass: 'process',
      columnType: TransactionColumnType.PROCESS,
      canFilterBySingleOption: true,
    },
    type: {
      name: 'TYPE',
      cssClass: 'transaction-type',
      columnType: TransactionColumnType.TRANSACTION_TYPE,
      canFilterBySingleOption: true,
    },
    layerOrDisplayId: {
      name: 'LAYER/DISP ID',
      cssClass: 'layer-or-display-id right-align',
      columnType: TransactionColumnType.LAYER_OR_DISPLAY_ID,
      canFilterBySingleOption: true,
    },
    flags: {
      name: 'CHANGES',
      cssClass: 'flags',
      columnType: TransactionColumnType.FLAGS,
    },
  };

  protected override keepCalculated = true;
  protected override logPresenter = new LogPresenter<LogEntry>();
  protected override propertiesPresenter: PropertiesPresenter;
  protected override crossTraceResolver: CrossTraceLinkResolver;

  private readonly layerIdToName = new Map<number, string>();
  private readonly logClickablePropertyBuilder: LogClickablePropertyBuilder;

  constructor(
    trace: Trace<HierarchyTreeNode>,
    traces: Traces,
    store: Store,
    notifyViewCallback: NotifyLogViewCallbackType<UiData>,
  ) {
    super(trace, store, notifyViewCallback, UiData.createEmpty(), traces);
    this.propertiesPresenter = new PropertiesPresenter(
      createPersistentStoreProxy<UserOptions>(
        'TransactionsPropertyOptions',
        {
          'showDefaults': makeShowDefaultsOption(),
        },
        store,
      ),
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
    this.logClickablePropertyBuilder = new LogClickablePropertyBuilder(
      this.crossTraceLinkDefs,
      this.traces,
      async (event) => {
        await this.emitAppEvent(event);
      },
    );
    this.crossTraceResolver = new CrossTraceLinkResolver(
      this.crossTraceLinkDefs,
    );
  }

  protected override makeHeaders(): LogHeader[] {
    return [
      new LogHeader(
        Presenter.COLUMNS.id,
        new LogSelectFilter([], false, '125'),
      ),
      new LogHeader(
        Presenter.COLUMNS.vsyncId,
        new LogSelectFilter([], false, '90'),
      ),
      new LogHeader(Presenter.COLUMNS.pid, new LogSelectFilter([])),
      new LogHeader(Presenter.COLUMNS.uid, new LogSelectFilter([])),
      new LogHeader(Presenter.COLUMNS.process, new LogSelectFilter([])),
      new LogHeader(
        Presenter.COLUMNS.type,
        new LogSelectFilter([], false, '175'),
      ),
      new LogHeader(
        Presenter.COLUMNS.layerOrDisplayId,
        new LogSelectFilter([]),
      ),
      new LogHeader(
        Presenter.COLUMNS.flags,
        new LogSelectFilter([], true, '250', '100%'),
      ),
    ];
  }

  protected override updateDefaultAllowlist(
    tree: PropertyTreeNode | undefined,
  ): void {
    if (!tree) {
      return;
    }
    const allowlist: string[] = [];
    tree
      .getChildByName('what')
      ?.formattedValue()
      .split(FLAG_SEPARATOR)
      .forEach((flag) => {
        const properties = layerChangeFlagToPropertiesMap.get(flag);
        if (properties !== undefined) {
          allowlist.push(...properties);
        } else if (flag.startsWith('e')) {
          const candidateProperty = flag.split('Changed')[0].slice(1);
          allowlist.push(
            candidateProperty[0].toLowerCase() + candidateProperty.slice(1),
          );
        }
      });
    this.propertiesPresenter.updateDefaultAllowList(allowlist);
  }

  protected override async makeUiDataEntries(): Promise<LogEntry[]> {
    const entries: LogEntry[] = [];
    const entryNodes = await this.trace.getAllEntryValues();

    for (
      let traceIndex = 0;
      traceIndex < this.trace.lengthEntries;
      ++traceIndex
    ) {
      const entry = this.trace.getEntry(traceIndex);
      const entryNode = assertDefined(entryNodes.at(traceIndex));
      const vsyncId = assertDefined(
        entryNode.getEagerPropertyByName('vsyncId')?.getValue<number>(),
      );

      for (const transactionNode of entryNode.getAllChildren()) {
        const transactionType = assertDefined(
          transactionNode.getEagerPropertyByName('transactionType'),
        ).formattedValue();
        const transactionIdValue =
          transactionNode
            .getEagerPropertyByName('transactionId')
            ?.formattedValue() ?? Presenter.VALUE_NA;
        const pid =
          transactionNode.getEagerPropertyByName('pid')?.formattedValue() ??
          Presenter.VALUE_NA;
        const uid =
          transactionNode.getEagerPropertyByName('uid')?.formattedValue() ??
          Presenter.VALUE_NA;
        const process =
          transactionNode
            .getEagerPropertyByName('processName')
            ?.formattedValue() ?? Presenter.VALUE_NA;
        const flags =
          transactionNode.getEagerPropertyByName('flagsId')?.formattedValue() ??
          Presenter.VALUE_NA;

        const layerId = transactionNode
          .getEagerPropertyByName('layerId')
          ?.formattedValue();
        const displayId = transactionNode
          .getEagerPropertyByName('displayId')
          ?.formattedValue();
        const layerOrDisplayId = this.getLayerOrDisplayIdFieldValue(
          layerId,
          displayId,
          entry,
        );

        let getPropertiesTree: LazyPropertiesStrategyType | undefined;
        switch (transactionType) {
          case TransactionType.LAYER_CHANGED:
          case TransactionType.DISPLAY_CHANGED:
          case TransactionType.LAYER_ADDED:
          case TransactionType.DISPLAY_ADDED:
            getPropertiesTree = async () => {
              return await transactionNode.getAllProperties();
            };
            break;

          default:
            // do nothing
            break;
        }

        const transactionId =
          this.logClickablePropertyBuilder.tryMakeClickable(
            'transactionId',
            transactionIdValue,
            entry,
          ) ?? transactionIdValue;

        const fields: LogField[] = [
          new LogField(Presenter.COLUMNS.id, transactionId),
          new LogField(Presenter.COLUMNS.vsyncId, vsyncId),
          new LogField(Presenter.COLUMNS.pid, pid),
          new LogField(Presenter.COLUMNS.uid, uid),
          new LogField(Presenter.COLUMNS.process, process),
          new LogField(Presenter.COLUMNS.type, transactionType),
          new LogField(
            Presenter.COLUMNS.layerOrDisplayId,
            layerOrDisplayId,
            undefined,
            undefined,
            undefined,
            this.getLayerOrDisplayIdTooltip(layerId, displayId),
          ),
          new LogField(Presenter.COLUMNS.flags, flags),
        ];
        entries.push(new LogEntry(entry, fields, getPropertiesTree));
      }
    }
    return entries;
  }

  protected override async updateFiltersInHeaders(headers: LogHeader[]) {
    await Promise.all(
      headers.map(async (header) => {
        if (header.filter instanceof LogSelectFilter) {
          const query = header.spec.columnType?.customQuery?.(this.trace);
          if (query) {
            const options = (await this.trace.customQuery(query)) as string[];
            const sorter = this.filterOptionSorters[header.spec.name];
            if (sorter) {
              options.sort(sorter);
            }
            header.filter.options = options;
          }
        }
      }),
    );
  }

  protected override async initializeTraceSpecificData() {
    const surfaceFlingerTrace = this.traces.getTrace(TraceType.SURFACE_FLINGER);
    if (surfaceFlingerTrace) {
      const layersIdAndName = await surfaceFlingerTrace.customQuery(
        new SfLayersIdAndNameQuery()
      );
      layersIdAndName.forEach((value) => {
        this.layerIdToName.set(value.id, value.name);
      });
    }
  }

  protected override async processActiveTraceChangedMetadata(
    metadata?: TraceEntryMetadata,
  ) {
    const transactionId = metadata?.['transactionId'];
    if (transactionId !== undefined) {
      await this.trySelectEntryByTransactionId(transactionId.toString());
    }
  }

  private async trySelectEntryByTransactionId(targetId: string): Promise<void> {
    const index = this.findLogEntryIndexByColumnValue(
      Presenter.COLUMNS.id,
      targetId,
    );
    if (index === -1) {
      return;
    }
    const activeEntry = this.uiData.entries[index];
    if (activeEntry?.traceEntry) {
      const position = TracePosition.fromTraceEntry(activeEntry.traceEntry);
      await this.emitAppEvent(new TracePositionUpdate(position, true));
    }
    this.uiData.scrollToIndex = index;
    await this.onLogEntryClick(index);
    this.notifyViewChanged();
  }

  private getLayerOrDisplayIdFieldValue(
    layerId: string | undefined,
    displayId: string | undefined,
    entry: TraceEntry<unknown>,
  ): LogFieldValue {
    if (layerId && layerId.length > 0) {
      return (
        this.logClickablePropertyBuilder.tryMakeClickable(
          'layerId',
          layerId,
          entry,
        ) ?? layerId
      );
    }
    if (displayId) {
      return (
        this.logClickablePropertyBuilder.tryMakeClickable(
          'displayId',
          displayId,
          entry,
        ) ?? displayId
      );
    }
    return Presenter.VALUE_NA;
  }

  private getLayerOrDisplayIdTooltip(
    layerId: string | undefined,
    displayId: string | undefined,
  ): string | undefined {
    if (layerId && layerId.length > 0) {
      const id = Number(layerId);
      if (!isNaN(id)) {
        return this.layerIdToName.get(id);
      }
    }
    return undefined;
  }

  private get crossTraceLinkDefs(): CrossTraceLinkDef[] {
    return [
      new PropertyNameCrossTraceLink(
        ['layerId', 'parentId', 'relativeParentId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        this.layerIdToName,
        (value) => {
          const val = Number(value);
          return !isNaN(val) && val > 0;
        },
      ),
    ];
  }
}

const layerChangeFlagToPropertiesMap = new Map([
  ['eReparent', ['parentId']],
  ['eRelativeLayerChanged', ['relativeParentId']],
  ['eLayerChanged', ['layerId']],
  ['ePositionChanged', ['x', 'y', 'z']],
]);

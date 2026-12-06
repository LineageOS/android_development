/*
 * Copyright (C) 2023 The Android Open Source Project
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
import {createPersistentStoreProxy} from '@common/store/persistent_store_proxy';
import {Store} from '@common/store/store';
import {Timestamp} from '@common/time/time';
import {WinscopeEvent} from '@messaging/winscope_event';
import {TransitionStatus} from '@trace/transitions/status';
import {TransitionColumnType} from '@trace/transitions/transition_column_type';
import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {WmWindowsTokenAndTitleQuery} from '@trace_api/custom_queries/wm_windows_token_and_title_query';
import {Trace, TraceEntry} from '@trace_api/trace';
import {TracePositionUpdate} from '@trace_api/trace_events';
import {TracePosition} from '@trace_api/trace_position';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertyTreeNode, PropertyValue} from '@tree_node/property_tree_node';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogClickablePropertyBuilder} from '@ui/shared/log/log_clickable_property_builder';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {
  ClickableProperty,
  ColumnSpec,
  LogEntry,
  LogField,
  LogFieldValue,
  LogHeader,
} from '@ui/shared/log/ui_data_log';
import {AddCrossTraceLinks} from '@ui/shared/operations/add_cross_trace_links';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';
import {
  CrossTraceLinkDef,
  PropertyNameCrossTraceLink,
} from '@ui/shared/viewers/cross_trace_link';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

import {UpdateTransitionParticipants} from '@ui/transitions/operations/update_transition_participants';

import {UiData} from './ui_data';

export class Presenter extends AbstractLogViewerPresenter<
  UiData,
  HierarchyTreeNode
> {
  private static readonly COLUMNS = {
    id: {
      name: 'Id',
      cssClass: 'transition-id right-align',
      columnType: TransitionColumnType.ID,
    },
    type: {
      name: 'Type',
      cssClass: 'transition-type',
      canFilterBySingleOption: true,
      columnType: TransitionColumnType.TYPE,
    },
    sendTime: {
      name: 'Send Time',
      cssClass: 'send-time time',
      columnType: TransitionColumnType.SEND_TIME,
    },
    dispatchTime: {
      name: 'Dispatch Time',
      cssClass: 'dispatch-time time',
      columnType: TransitionColumnType.DISPATCH_TIME,
    },
    duration: {
      name: 'Play Duration',
      cssClass: 'duration right-align',
      columnType: TransitionColumnType.DURATION,
    },
    handler: {
      name: 'Handler',
      cssClass: 'handler',
      canFilterBySingleOption: true,
      columnType: TransitionColumnType.HANDLER,
    },
    participants: {
      name: 'Participants',
      cssClass: 'participants',
      columnType: TransitionColumnType.PARTICIPANTS,
    },
    flags: {
      name: 'Flags',
      cssClass: 'flags',
      columnType: TransitionColumnType.FLAGS,
    },
    status: {
      name: 'Status',
      cssClass: 'status right-align',
      canFilterBySingleOption: true,
      columnType: TransitionColumnType.STATUS,
    },
  };
  private minTxId?: number;
  private maxTxId?: number;

  private readonly layerIdToName = new Map<number, string>();
  private readonly windowTokenToTitle = new Map<number, string>();
  private readonly uniqueFieldValues = new Map<ColumnSpec, Set<string>>();
  private readonly surfaceFlingerTrace: Trace<HierarchyTreeNode> | undefined;
  private readonly windowManagerTrace: Trace<HierarchyTreeNode> | undefined;
  private readonly updateTransitionParticipants =
    new UpdateTransitionParticipants(
      this.layerIdToName,
      this.windowTokenToTitle,
    );
  private readonly logClickablePropertyBuilder: LogClickablePropertyBuilder;

  protected override readonly crossTraceResolver = new CrossTraceLinkResolver(
    this.crossTraceLinkDefs,
  );

  protected override keepCalculated = false;
  protected override logPresenter = new LogPresenter<
    LogEntry<HierarchyTreeNode>
  >(false);
  protected override propertiesPresenter: PropertiesPresenter;

  constructor(
    trace: Trace<HierarchyTreeNode>,
    traces: Traces,
    store: Store,
    notifyViewCallback: NotifyLogViewCallbackType<UiData>,
  ) {
    super(trace, store, notifyViewCallback, UiData.createEmpty(), traces);
    this.surfaceFlingerTrace = traces.getTrace(TraceType.SURFACE_FLINGER);
    this.windowManagerTrace = traces.getTrace(TraceType.WINDOW_MANAGER);
    this.propertiesPresenter = new PropertiesPresenter(
      createPersistentStoreProxy<UserOptions>(
        'transitionsOpts',
        {},
        new InMemoryStorage(),
      ),
      new TextFilter(),
      ['layers', 'windows'],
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

    if (this.windowManagerTrace) {
      const windowsTokenAndTitle = await this.windowManagerTrace.customQuery(
        new WmWindowsTokenAndTitleQuery(),
      );
      windowsTokenAndTitle.forEach((value) => {
        this.windowTokenToTitle.set(value.token, value.title);
      });
    }

    const txTrace = this.traces.getTrace<HierarchyTreeNode>(
      TraceType.TRANSACTIONS,
    );
    const txTraceLength = txTrace?.lengthEntries ?? 0;
    if (!txTrace || txTraceLength === 0) {
      return;
    }
    const getTxIds = (entry: HierarchyTreeNode) =>
      entry
        .getAllChildren()
        .map((tx) =>
          Number(tx.getEagerPropertyByName('transactionId')?.getValue()),
        )
        .filter((id) => !isNaN(id));

    const firstEntry = await txTrace.getEntry(0).getValue();
    const firstTxIds = getTxIds(firstEntry);
    this.minTxId = firstTxIds.length > 0 ? Math.min(...firstTxIds) : undefined;

    const lastEntry = await txTrace.getEntry(txTraceLength - 1).getValue();
    const lastTxIds = getTxIds(lastEntry);
    this.maxTxId = lastTxIds.length > 0 ? Math.max(...lastTxIds) : undefined;
  }

  protected override makeHeaders(): LogHeader[] {
    return [
      new LogHeader(Presenter.COLUMNS.id),
      new LogHeader(
        Presenter.COLUMNS.type,
        new LogSelectFilter([], false, '175'),
      ),
      new LogHeader(Presenter.COLUMNS.sendTime),
      new LogHeader(Presenter.COLUMNS.dispatchTime),
      new LogHeader(Presenter.COLUMNS.duration),
      new LogHeader(
        Presenter.COLUMNS.handler,
        new LogSelectFilter([], false, '250'),
      ),
      new LogHeader(
        Presenter.COLUMNS.participants,
        new LogSelectFilter([], true, '250', '100%'),
      ),
      new LogHeader(
        Presenter.COLUMNS.flags,
        new LogSelectFilter([], true, '250', '100%'),
      ),
      new LogHeader(Presenter.COLUMNS.status, new LogSelectFilter([])),
    ];
  }

  protected override async makeUiDataEntries(
    headers: LogHeader[],
  ): Promise<Array<LogEntry<HierarchyTreeNode>>> {
    // Revisit:: Ideally we should refactor the parsers to
    // keep a map of time -> rowId, instead of relying on table order
    headers.forEach((header) => {
      if (!header.filter) return;
      this.uniqueFieldValues.set(header.spec, new Set());
    });
    const transitions = await this.makeTransitions();
    this.sortTransitions(transitions);
    return transitions;
  }

  protected override async updateFiltersInHeaders(headers: LogHeader[]) {
    headers.forEach((header) => {
      if (!(header.filter instanceof LogSelectFilter)) return;
      header.filter.options = this.getUniqueUiDataEntryValues(header.spec);
    });
  }

  private getUniqueUiDataEntryValues(spec: ColumnSpec): string[] {
    const result = [...assertDefined(this.uniqueFieldValues.get(spec))];

    result.sort((a, b) => {
      const aIsNumber = !isNaN(Number(a));
      const bIsNumber = !isNaN(Number(b));

      if (aIsNumber && bIsNumber) {
        return Number(a) - Number(b);
      } else if (aIsNumber) {
        return 1; // place number after strings in the result
      } else if (bIsNumber) {
        return -1; // place number after strings in the result
      }

      // a and b are both strings
      if (a < b) {
        return -1;
      } else if (a > b) {
        return 1;
      } else {
        return 0;
      }
    });

    return result;
  }

  private sortTransitions(transitions: LogEntry[]) {
    const getId = (a: LogEntry) =>
      assertDefined(
        a.fields.find((field) => field.spec === Presenter.COLUMNS.id),
      ).value;
    transitions.sort((a: LogEntry, b: LogEntry) => {
      return getId(a) <= getId(b) ? -1 : 1;
    });
  }

  private async makeTransitions(): Promise<Array<LogEntry<HierarchyTreeNode>>> {
    const transitions: Array<LogEntry<HierarchyTreeNode>> = [];
    const entryNodes = await this.trace.getAllEntryValues();

    for (
      let traceIndex = 0;
      traceIndex < this.trace.lengthEntries;
      ++traceIndex
    ) {
      const entry = assertDefined(this.trace.getEntry(traceIndex));
      const transitionNode = entryNodes.at(traceIndex);
      if (!transitionNode) {
        // some transitions may be corrupted
        continue;
      }
      this.updateTransitionParticipants.apply(transitionNode);

      const transitionType =
        this.extractAndFormatTransitionType(transitionNode);
      const handler = this.extractAndFormatHandler(transitionNode);
      const participants = this.extractAndFormatParticipants(
        transitionNode,
        entry,
      );
      const flags = this.extractAndFormatFlags(transitionNode);
      const [status, statusIcon, statusIconColor] =
        this.extractAndFormatStatus(transitionNode);

      const sendTs = transitionNode
        .getEagerPropertyByName('sendTimeNs')
        ?.getValue<Timestamp>();
      const dispatchTs = transitionNode
        .getEagerPropertyByName('dispatchTimeNs')
        ?.getValue<Timestamp>();
      const transitionId = assertDefined(
        transitionNode
          .getEagerPropertyByName('transitionId')
          ?.getValue<number>(),
      );
      const duration =
        transitionNode.getEagerPropertyByName('durationNs')?.formattedValue() ??
        Presenter.VALUE_NA;

      const fields: LogField[] = [
        new LogField(Presenter.COLUMNS.id, transitionId),
        new LogField(Presenter.COLUMNS.type, transitionType),
        new LogField(
          Presenter.COLUMNS.sendTime,
          sendTs ?? Presenter.VALUE_NA,
          undefined,
          undefined,
          sendTs !== undefined,
        ),
        new LogField(
          Presenter.COLUMNS.dispatchTime,
          dispatchTs ?? Presenter.VALUE_NA,
          undefined,
          undefined,
          sendTs === undefined && dispatchTs !== undefined,
        ),
        new LogField(Presenter.COLUMNS.duration, duration),
        new LogField(Presenter.COLUMNS.handler, handler),
        new LogField(Presenter.COLUMNS.participants, participants),
        new LogField(Presenter.COLUMNS.flags, flags),
        new LogField(
          Presenter.COLUMNS.status,
          status,
          statusIcon,
          statusIconColor,
        ),
      ];
      transitions.push(
        new LogEntry(entry, fields, async () => {
          return await transitionNode.getAllProperties();
        }),
      );
    }

    return transitions;
  }

  private extractAndFormatTransitionType(
    transition: HierarchyTreeNode,
  ): string {
    const transitionType =
      transition.getEagerPropertyByName('transitionType')?.formattedValue() ??
      'NONE';
    assertDefined(this.uniqueFieldValues.get(Presenter.COLUMNS.type)).add(
      transitionType,
    );
    return transitionType;
  }

  private extractAndFormatHandler(transition: HierarchyTreeNode): string {
    const handler =
      transition.getEagerPropertyByName('handler')?.formattedValue() ??
      Presenter.VALUE_NA;
    assertDefined(this.uniqueFieldValues.get(Presenter.COLUMNS.handler)).add(
      handler,
    );
    return handler;
  }

  private extractAndFormatFlags(transition: HierarchyTreeNode): string {
    const flags =
      transition.getEagerPropertyByName('flags')?.formattedValue() ??
      Presenter.VALUE_NA;

    const uniqueFlags = assertDefined(
      this.uniqueFieldValues.get(Presenter.COLUMNS.flags),
    );
    flags
      .split('|')
      .map((flag) => flag.trim())
      .forEach((flag) => {
        uniqueFlags.add(flag);
      });

    return flags;
  }

  private extractAndFormatParticipants(
    transition: HierarchyTreeNode,
    entry: TraceEntry<HierarchyTreeNode>,
  ): LogFieldValue {
    const layers: readonly PropertyTreeNode[] =
      transition.getEagerPropertyByName('layers')?.getAllChildren() ?? [];
    const windows: readonly PropertyTreeNode[] =
      transition.getEagerPropertyByName('windows')?.getAllChildren() ?? [];

    if (layers.length === 0 && windows.length === 0) {
      return Presenter.VALUE_NA;
    }

    const uniqueParticipants = assertDefined(
      this.uniqueFieldValues.get(Presenter.COLUMNS.participants),
    );
    layers.forEach((layer) => {
      uniqueParticipants.add(layer.formattedValue());
    });
    windows.forEach((window) => {
      uniqueParticipants.add(window.formattedValue());
    });

    const result: Array<string | ClickableProperty> = [];

    const mapNode = (
      node: PropertyTreeNode,
      propName: string,
    ): ClickableProperty | string | undefined => {
      const val = node.getValue();
      if (val === undefined) {
        return undefined;
      }
      const clickable = this.logClickablePropertyBuilder.tryMakeClickable(
        propName,
        Number(val),
        entry,
      );
      if (Array.isArray(clickable)) {
        const clickableProp = clickable[0] as ClickableProperty;
        clickableProp.propertyValue = node.formattedValue();
        clickableProp.tooltip = undefined;
        return clickableProp;
      }
      return node.formattedValue();
    };

    const pushWithSeparator = (items: Array<string | ClickableProperty>) => {
      items.forEach((item, index) => {
        result.push(item);
        if (index < items.length - 1) {
          result.push(', ');
        }
      });
    };

    if (layers.length > 0) {
      result.push('Layers: ');
      const formattedLayers = layers
        .map((node) => mapNode(node, 'layerId'))
        .filter((v): v is ClickableProperty | string => v !== undefined);
      pushWithSeparator(formattedLayers);
    }

    if (windows.length > 0) {
      if (result.length > 0) {
        result.push('\n');
      }
      result.push('Windows: ');
      const formattedWindows = windows
        .map((node) => mapNode(node, 'windowToken'))
        .filter((v): v is ClickableProperty | string => v !== undefined);
      pushWithSeparator(formattedWindows);
    }

    return result;
  }

  private extractAndFormatStatus(
    transitionNode: HierarchyTreeNode,
  ): [string, string | undefined, string | undefined] {
    const status =
      transitionNode.getEagerPropertyByName('status')?.formattedValue() ??
      Presenter.VALUE_NA;
    let statusIcon: string | undefined;
    let statusIconColor: string | undefined;
    if (status === TransitionStatus.MERGED) {
      statusIcon = 'merge';
      statusIconColor = 'gray';
    } else if (status === TransitionStatus.ABORTED) {
      statusIcon = 'close';
      statusIconColor = 'red';
    } else if (status === TransitionStatus.PLAYED) {
      statusIcon = 'check';
      statusIconColor = 'green';
    }
    assertDefined(this.uniqueFieldValues.get(Presenter.COLUMNS.status)).add(
      status,
    );
    return [status, statusIcon, statusIconColor];
  }

  private get crossTraceLinkDefs(): CrossTraceLinkDef[] {
    const crossTraceLinkDef: CrossTraceLinkDef = {
      //Revisit:: properly validate through custom query
      match: (name, value) => {
        if (!['finishTransactionId', 'startTransactionId'].includes(name)) {
          return false;
        }
        if (this.minTxId === undefined || this.maxTxId === undefined) {
          return false;
        }
        const nVal = Number(value);
        return !isNaN(nVal) && nVal >= this.minTxId && nVal <= this.maxTxId;
      },
      emitEvents: (traces, name, value, position) => {
        const trace = traces.getTrace(TraceType.TRANSACTIONS);
        if (!trace || !value) {
          return [];
        }
        const request = [];
        if (position) {
          request.push(new TracePositionUpdate(position, true));
        }
        request.push(
          new TabbedViewSwitchRequest(trace, {'transactionId': value}),
        );
        return request;
      },
      displayAsTooltip: false,
    };

    return [
      new PropertyNameCrossTraceLink(
        ['layerId'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        this.layerIdToName,
        (value) => this.layerIdToName.has(Number(value)),
      ),
      new PropertyNameCrossTraceLink(
        ['windowToken', 'windowId'],
        TraceType.WINDOW_MANAGER,
        'wmToken',
        this.windowTokenToTitle,
        (value) => this.windowTokenToTitle.has(Number(value)),
      ),
      crossTraceLinkDef,
    ];
  }
}

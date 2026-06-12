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
import {FLAG_SEPARATOR} from '@trace/formatters';
import {TransactionColumnType} from '@trace/transactions/transaction_column_type';
import {TransactionType} from '@trace/transactions/transaction_type';
import {Trace} from '@trace_api/trace';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {LazyPropertiesStrategyType} from '@tree_node/properties_provider';
import {PropertyTreeNode} from '@tree_node/property_tree_node';
import {AbstractLogViewerPresenter, NotifyLogViewCallbackType,} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogSelectFilter} from '@ui/shared/log/log_filters';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {LogField, LogHeader} from '@ui/shared/log/ui_data_log';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';

import {TransactionsEntry, UiData} from './ui_data';

/**
 * Presenter for the Transactions viewer.
 */
export class Presenter extends
    AbstractLogViewerPresenter<UiData, HierarchyTreeNode> {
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
      name: 'Flags',
      cssClass: 'flags',
      columnType: TransactionColumnType.FLAGS,
    },
  };

  protected override keepCalculated = true;
  protected override logPresenter = new LogPresenter<TransactionsEntry>();
  protected override propertiesPresenter: PropertiesPresenter;

  constructor(
      trace: Trace<HierarchyTreeNode>,
      store: Store,
      notifyViewCallback: NotifyLogViewCallbackType<UiData>,
  ) {
    super(trace, store, notifyViewCallback, UiData.createEmpty());
    this.propertiesPresenter = new PropertiesPresenter(
        createPersistentStoreProxy<UserOptions>(
            'TransactionsPropertyOptions',
            {
              'showDefaults': {
                name: 'Show defaults',
                enabled: false,
                tooltip: `
                  If checked, shows the value of all properties.
                  Otherwise, hides all properties whose value is
                  the default for its data type.
                `,
              },
            },
            store,
            ),
        new TextFilter(),
        [],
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
      tree: PropertyTreeNode|undefined,
      ): void {
    if (!tree) {
      return;
    }
    const allowlist: string[] = [];
    tree.getChildByName('what')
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

  protected override async makeUiDataEntries(): Promise<TransactionsEntry[]> {
    const entries: TransactionsEntry[] = [];
    const entryNodes = await this.trace.getAllEntryValues();

    for (let traceIndex = 0; traceIndex < this.trace.lengthEntries;
         ++traceIndex) {
      const entry = this.trace.getEntry(traceIndex);
      const entryNode = assertDefined(entryNodes.at(traceIndex));
      const vsyncId = assertDefined(
          entryNode.getEagerPropertyByName('vsyncId')?.getValue<number>(),
      );

      for (const transactionNode of entryNode.getAllChildren()) {
        const transactionType =
            assertDefined(
                transactionNode.getEagerPropertyByName('transactionType'),
                )
                .formattedValue();
        const transactionId =
            transactionNode.getEagerPropertyByName('transactionId')
                ?.formattedValue() ??
            Presenter.VALUE_NA;
        const pid =
            transactionNode.getEagerPropertyByName('pid')?.formattedValue() ??
            Presenter.VALUE_NA;
        const uid =
            transactionNode.getEagerPropertyByName('uid')?.formattedValue() ??
            Presenter.VALUE_NA;
        const process = transactionNode.getEagerPropertyByName('processName')
                            ?.formattedValue() ??
            Presenter.VALUE_NA;
        const flags = transactionNode.getEagerPropertyByName('flagsId')
                          ?.formattedValue() ??
            Presenter.VALUE_NA;

        const layerId =
            transactionNode.getEagerPropertyByName('layerId')?.formattedValue();
        const displayId = transactionNode.getEagerPropertyByName('displayId')
                              ?.formattedValue();
        const layerOrDisplayId = (layerId?.length ?? 0) > 0 ?
            assertDefined(layerId) :
            (displayId ?? Presenter.VALUE_NA);

        let getPropertiesTree: LazyPropertiesStrategyType|undefined;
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

        const fields: LogField[] = [
          new LogField(Presenter.COLUMNS.id, transactionId),
          new LogField(Presenter.COLUMNS.vsyncId, vsyncId),
          new LogField(Presenter.COLUMNS.pid, pid),
          new LogField(Presenter.COLUMNS.uid, uid),
          new LogField(Presenter.COLUMNS.process, process),
          new LogField(Presenter.COLUMNS.type, transactionType),
          new LogField(Presenter.COLUMNS.layerOrDisplayId, layerOrDisplayId),
          new LogField(Presenter.COLUMNS.flags, flags),
        ];
        entries.push(new TransactionsEntry(entry, fields, getPropertiesTree));
      }
    }
    return entries;
  }

  protected override async updateFiltersInHeaders(headers: LogHeader[]) {
    await Promise.all(
        headers.map((header) => this.updateFilterByCustomQuery(header)),
    );
  }
}

const layerChangeFlagToPropertiesMap = new Map([
  ['eReparent', ['parentId']],
  ['eRelativeLayerChanged', ['relativeParentId']],
  ['eLayerChanged', ['layerId']],
  ['ePositionChanged', ['x', 'y', 'z']],
]);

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
import {Store} from '@common/store/store';
import {Timestamp} from '@common/time/time';
import {TimeDuration} from '@common/time/time_duration';
import {Trace} from '@trace_api/trace';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {
  AbstractLogViewerPresenter,
  NotifyLogViewCallbackType,
} from '@ui/shared/log/abstract_log_viewer_presenter';
import {LogPresenter} from '@ui/shared/log/log_presenter';
import {LogEntry, LogField, LogHeader} from '@ui/shared/log/ui_data_log';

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

  constructor(
    trace: Trace<HierarchyTreeNode>,
    store: Store,
    notifyViewCallback: NotifyLogViewCallbackType<UiData>,
  ) {
    super(trace, store, notifyViewCallback, UiData.createEmpty());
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
      cujs.push(new LogEntry(entry, fields));
    }

    return cujs;
  }
}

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

import {ViewerInput} from '@app/input/viewer_input';
import {ViewerInputMethodClients} from '@app/input_method/clients/viewer_input_method_clients';
import {ViewerInputMethodManagerService} from '@app/input_method/imms/viewer_input_method_manager_service';
import {ViewerInputMethodService} from '@app/input_method/ims/viewer_input_method_service';
import {ViewerJankCujs} from '@app/jank_cujs/viewer_jank_cujs';
import {ViewerScreenRecording} from '@app/media_based/viewer_screen_recording';
import {ViewerScreenshot} from '@app/media_based/viewer_screenshot';
import {ViewerProtoLog} from '@app/protolog/viewer_protolog';
import {ViewerSearch} from '@app/search/viewer_search';
import {AngularViewer} from '@app/shared/angular_viewer';
import {ViewerSurfaceFlinger} from '@app/surface_flinger/viewer_surface_flinger';
import {ViewerTransactions} from '@app/transactions/viewer_transactions';
import {ViewerTransitions} from '@app/transitions/viewer_transitions';
import {ViewerViewCapture} from '@app/view_capture/viewer_view_capture';
import {ViewerWindowManager} from '@app/window_manager/viewer_window_manager';
import {Store} from '@common/store/store';
import {TimestampConverter} from '@common/time/timestamp_converter';
import {Trace} from '@trace_api/trace';
import {compareByDisplayOrder, TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {ViewType} from '@ui/shared/viewers/viewer';

export class ViewerFactory {
  createViewers(
      traces: Traces,
      store: Store,
      timestampConverter: TimestampConverter,
      ): AngularViewer[] {
    const viewers: AngularViewer[] = [];

    for (const trace of traces) {
      if (trace.isPerfetto()) {
        viewers.push(new ViewerSearch(traces, store, timestampConverter));
        break;
      }
    }

    viewers.push(...this.createSingleTraceViewers(traces, store));
    viewers.push(...this.createMultiTraceViewers(traces, store));

    // Note:
    // the final order of tabs/views in the UI corresponds the order of the
    // respective viewers below
    return viewers.sort((a, b) => {
      const aViewType = a.getViewType();
      const bViewType = b.getViewType();
      if (aViewType === ViewType.TRACE_TAB &&
          bViewType === ViewType.TRACE_TAB) {
        return compareByDisplayOrder(
            a.getTraces()[0].type,
            b.getTraces()[0].type,
        );
      } else if (
          aViewType === ViewType.GLOBAL_SEARCH &&
          bViewType !== ViewType.GLOBAL_SEARCH) {
        return -1;
      } else if (
          aViewType !== ViewType.GLOBAL_SEARCH &&
          bViewType === ViewType.GLOBAL_SEARCH) {
        return 1;
      } else {
        return a.getTitle() < b.getTitle() ? -1 : 1;
      }
    });
  }

  private createSingleTraceViewers(
      traces: Traces,
      store: Store,
      ): AngularViewer[] {
    const viewers: AngularViewer[] = [];

    // instantiate one viewer for one trace
    traces.forEachTrace((trace) => {
      const nodeTrace = trace as Trace<HierarchyTreeNode>;
      switch (trace.type) {
        case TraceType.SURFACE_FLINGER:
          viewers.push(new ViewerSurfaceFlinger(nodeTrace, traces, store));
          break;
        case TraceType.WINDOW_MANAGER:
          viewers.push(new ViewerWindowManager(nodeTrace, traces, store));
          break;
        case TraceType.INPUT_METHOD_CLIENTS:
          viewers.push(new ViewerInputMethodClients(nodeTrace, traces, store));
          break;
        case TraceType.INPUT_METHOD_MANAGER_SERVICE:
          viewers.push(
              new ViewerInputMethodManagerService(nodeTrace, traces, store),
          );
          break;
        case TraceType.INPUT_METHOD_SERVICE:
          viewers.push(new ViewerInputMethodService(nodeTrace, traces, store));
          break;
        case TraceType.TRANSACTIONS:
          viewers.push(new ViewerTransactions(nodeTrace, traces, store));
          break;
        case TraceType.PROTO_LOG:
          viewers.push(new ViewerProtoLog(nodeTrace, traces, store));
          break;
        case TraceType.TRANSITION:
          viewers.push(new ViewerTransitions(nodeTrace, traces, store));
          break;
        case TraceType.CUJS:
          viewers.push(new ViewerJankCujs(nodeTrace, traces, store));
          break;
        default:
          break;
      }
    });
    return viewers;
  }

  private createMultiTraceViewers(
      traces: Traces,
      store: Store,
      ): AngularViewer[] {
    const viewers: AngularViewer[] = [];

    // instantiate one viewer for N traces
    const availableTraceTypes = new Set(traces.mapTrace((trace) => trace.type));

    if (availableTraceTypes.has(TraceType.VIEW_CAPTURE)) {
      viewers.push(new ViewerViewCapture(traces, store));
    }
    if (availableTraceTypes.has(TraceType.INPUT_EVENT_MERGED)) {
      viewers.push(new ViewerInput(traces, store));
    }
    if (availableTraceTypes.has(TraceType.SCREEN_RECORDING)) {
      viewers.push(new ViewerScreenRecording(traces, store));
    }
    if (availableTraceTypes.has(TraceType.SCREENSHOT)) {
      viewers.push(new ViewerScreenshot(traces, store));
    }

    return viewers;
  }
}

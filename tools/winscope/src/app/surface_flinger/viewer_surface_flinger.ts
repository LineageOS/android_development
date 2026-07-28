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

import {AbstractHierarchyViewer} from '@app/shared/abstract_hierarchy_viewer';
import {Store} from '@common/store/store';
import {Trace} from '@trace_api/trace';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {Presenter} from '@ui/surface_flinger/presenter';
import {UiData} from '@ui/surface_flinger/ui_data';

import {ViewerSurfaceFlingerComponent} from './viewer_surface_flinger_component';

/**
 * Viewer for Surface Flinger traces.
 */
export class ViewerSurfaceFlinger extends AbstractHierarchyViewer<
  HierarchyTreeNode,
  UiData,
  Presenter
> {
  constructor(trace: Trace<HierarchyTreeNode>, traces: Traces, store: Store) {
    super(trace, traces, ViewerSurfaceFlingerComponent, store);
  }

  protected override createPresenter(
    trace: Trace<HierarchyTreeNode>,
    traces: Traces,
    store: Store,
    notifyViewCallback: (uiData: UiData) => void,
  ): Presenter {
    return new Presenter(trace, traces, store, notifyViewCallback);
  }

  protected override addViewerSpecificListeners(
    component: ViewerSurfaceFlingerComponent,
  ) {
    component.onRectsDblClick.subscribe(async (detail) => {
      await this.presenter.onRectDoubleClick(detail);
    });
    component.onRectTypeButtonClick.subscribe((detail) => {
      this.presenter.onRectTypeButtonClicked(detail);
    });
    component.onPropagatePropertyClick.subscribe(async (node) => {
      await this.presenter.onPropagatePropertyClick(node);
    });
  }
}

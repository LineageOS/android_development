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
import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {Trace} from '@trace_api/trace';
import {
  ActiveTraceChanged,
  TraceEntryMetadata,
  TracePositionUpdate,
} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertyTreeNode, PropertyValue} from '@tree_node/property_tree_node';
import {
  AbstractHierarchyViewerPresenter,
  NotifyHierarchyViewCallbackType,
} from '@ui/shared/hierarchy/abstract_hierarchy_viewer_presenter';
import {
  HierarchyPresenter,
  SelectedTree,
  TraceAndTrees,
} from '@ui/shared/hierarchy/hierarchy_presenter';
import {UiHierarchyTreeNode} from '@ui/shared/hierarchy/ui_hierarchy_tree_node';
import {AddCrossTraceLinks} from '@ui/shared/operations/add_cross_trace_links';
import {PlaybackPresenter} from '@ui/shared/playback/playback_presenter';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {DisplayIdentifier} from '@ui/shared/rects/display_identifier';
import {RectLegendFactory, TraceRectType} from '@ui/shared/rects/rect_spec';
import {RectsPresenter} from '@ui/shared/rects/rects_presenter';
import {UiRect} from '@ui/shared/rects/ui_rect';
import {makeUiRects} from '@ui/shared/rects/ui_rect_factory';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {
  makeFlatOption,
  makeIgnoreRectShowStateOption,
  makeKeyNavigationOption,
  makeShowDefaultsOption,
  makeShowDiffOption,
  makeShowOnlyVisibleOption,
  makeSimplifyNamesOption,
  UserOptions,
} from '@ui/shared/user_input/user_options';
import {
  CrossTraceLinkDef,
  PropertyNameCrossTraceLink,
} from '@ui/shared/viewers/cross_trace_link';
import {CrossTraceLinkResolver} from '@ui/shared/viewers/cross_trace_link_resolver';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';
import {HashCodeCrossTraceLink} from './hash_code_cross_trace_link';

import {UiData} from './ui_data';

export class Presenter extends AbstractHierarchyViewerPresenter<UiData> {
  static readonly DENYLIST_PROPERTY_NAMES = [
    'name',
    'children',
    'dpiX',
    'dpiY',
  ];

  protected override hierarchyPresenter = new HierarchyPresenter(
    createPersistentStoreProxy<UserOptions>(
      'WmHierarchyOptions',
      {
        'showDiff': makeShowDiffOption(),
        'showOnlyVisible': makeShowOnlyVisibleOption(),
        'simplifyNames': makeSimplifyNamesOption(),
        'flat': makeFlatOption(),
        'keyNavigation': makeKeyNavigationOption(),
      },
      this.store,
    ),
    new TextFilter(),
    Presenter.DENYLIST_PROPERTY_NAMES,
    true,
    false,
    this.getEntryFormattedTimestamp,
  );
  protected override rectsPresenter = new RectsPresenter(
    createPersistentStoreProxy<UserOptions>(
      'WmRectsOptions',
      {
        'ignoreRectShowState': makeIgnoreRectShowStateOption(),
        'showOnlyVisible': makeShowOnlyVisibleOption(),
      },
      this.store,
    ),
    (tree: HierarchyTreeNode) => makeUiRects(tree),
    this.getDisplays,
    this.convertRectIdtoContainerName,
  );
  protected override propertiesPresenter: PropertiesPresenter;
  protected override multiTraceType = undefined;
  protected override playbackPresenter = new PlaybackPresenter(
    (event) => {
      return this.emitWinscopeEvent(event);
    },
    assertDefined(this.traces.getTrace(TraceType.WINDOW_MANAGER)),
  );

  protected override readonly crossTraceLinkResolver: CrossTraceLinkResolver;
  private readonly layerIdToName = new Map<number, string>();
  private isTraceSpecificDataInitialized = false;

  constructor(
    trace: Trace<HierarchyTreeNode>,
    traces: Traces,
    store: Readonly<Store>,
    notifyViewCallback: NotifyHierarchyViewCallbackType<UiData>,
  ) {
    const uiData = new UiData();
    uiData.rectSpec = {
      type: TraceRectType.WINDOW_STATES,
      icon: TRACE_INFO[TraceType.WINDOW_MANAGER].icon,
      legend: RectLegendFactory.makeLegendForWindowStateRects(),
    };
    super(trace, traces, store, notifyViewCallback, uiData);

    this.propertiesPresenter = new PropertiesPresenter(
      createPersistentStoreProxy<UserOptions>(
        'WmPropertyOptions',
        {
          'showDiff': makeShowDiffOption(),
          'showDefaults': makeShowDefaultsOption(),
        },
        this.store,
      ),
      new TextFilter(),
      Presenter.DENYLIST_PROPERTY_NAMES,
      [
        new AddCrossTraceLinks(
          this.crossTraceLinkDefs,
          this.traces,
          () => this.currentPosition?.timestamp,
        ),
      ],
    );

    this.crossTraceLinkResolver = new CrossTraceLinkResolver(
      this.crossTraceLinkDefs,
    );
  }

  override async onHighlightedNodeChange(item: UiHierarchyTreeNode) {
    await this.applyHighlightedNodeChange(item);
    this.refreshUIData();
  }

  override async onHighlightedIdChange(newId: string) {
    await this.applyHighlightedIdChange(newId);
    this.refreshUIData();
  }

  protected override getOverrideDisplayName(
    selected: SelectedTree,
  ): string | undefined {
    if (!selected.tree.isRoot()) {
      return undefined;
    }
    return this.hierarchyPresenter
      .getCurrentHierarchyTreeNames(selected.trace)
      ?.at(0);
  }

  protected override keepCalculated(_: HierarchyTreeNode): boolean {
    return false;
  }

  protected override refreshUIData() {
    this.refreshHierarchyViewerUiData();
  }

  private getDisplays(rects: UiRect[]): DisplayIdentifier[] {
    const ids: DisplayIdentifier[] = [];
    rects.forEach((rect: UiRect) => {
      if (!rect.isDisplay) return;
      const displayName = rect.label.slice(10, rect.label.length);
      ids.push({
        displayId: rect.id,
        groupId: rect.groupId,
        name: displayName,
        isActive: rect.isActiveDisplay,
      });
    });
    return ids.sort();
  }

  private convertRectIdtoContainerName(id: string) {
    const parts = id.split(' ');
    return parts.slice(2).join(' ');
  }

  protected override async onViewerSpecificWinscopeEvent(event: WinscopeEvent) {
    if (event instanceof ActiveTraceChanged) {
      await this.onActiveTraceChanged(event);
    }
  }

  private async onActiveTraceChanged(event: ActiveTraceChanged) {
    await this.handleNavigationMetadata(event.metadata);
  }

  protected override async handleNavigationMetadata(
    metadata: TraceEntryMetadata | undefined,
  ) {
    const targetToken = metadata?.['wmToken'] as string | undefined;
    if (targetToken !== undefined) {
      const trees = this.hierarchyPresenter.getAllCurrentHierarchyTrees();
      if (!trees) {
        return;
      }
      const hexToken = Number(targetToken).toString(16);
      const target = this.findNodeByPredicate(
        trees,
        (node: HierarchyTreeNode) => node.id.includes(hexToken),
      );
      if (target && this.getHighlightedItem() !== target.id) {
        await this.onHighlightedIdChange(target.id);
      }
    }
  }

  private findNodeByPredicate(
    trees: TraceAndTrees[],
    predicate: (node: HierarchyTreeNode) => boolean,
  ): HierarchyTreeNode | undefined {
    for (const traceAndTrees of trees) {
      for (const tree of traceAndTrees.trees) {
        const targetNode = tree.findDfs(predicate);
        if (targetNode) {
          return targetNode;
        }
      }
    }
    return undefined;
  }

  protected override async initializeIfNeeded(event: TracePositionUpdate) {
    if (this.isTraceSpecificDataInitialized) {
      return;
    }
    const sfTrace = this.traces.getTrace(TraceType.SURFACE_FLINGER);
    if (sfTrace) {
      const idAndNames = await sfTrace.customQuery(
        new SfLayersIdAndNameQuery(),
      );
      for (const entry of idAndNames) {
        this.layerIdToName.set(entry.id, entry.name);
      }
    }
    this.isTraceSpecificDataInitialized = true;
  }

  private get crossTraceLinkDefs(): CrossTraceLinkDef[] {
    return [
      new PropertyNameCrossTraceLink(
        ['layerId', 'parentId', 'relativeParentId', 'zOrderRelativeOf'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        this.layerIdToName,
      ),
      new PropertyNameCrossTraceLink(
        ['name', 'layerName'],
        TraceType.SURFACE_FLINGER,
        'sfLayerName',
      ),
      new HashCodeCrossTraceLink(),
    ];
  }
}

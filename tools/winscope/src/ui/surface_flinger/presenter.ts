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

import {
  assertBigInt,
  assertDefined,
  assertNumberOrUndefined,
  assertString,
} from '@common/assert';
import {createPersistentStoreProxy} from '@common/store/persistent_store_proxy';
import {Store} from '@common/store/store';
import {WinscopeEvent} from '@messaging/winscope_event';
import {EMPTY_OBJ_STRING, FixedStringFormatter} from '@trace/formatters';
import {LayerFlag} from '@trace/surface_flinger/layer_flag';
import {CustomQueryType} from '@trace_api/custom_query';
import {Trace} from '@trace_api/trace';
import {findCorrespondingEntry} from '@trace_api/trace_entry_finder';
import {
  ActiveTraceChanged,
  TraceEntryMetadata,
  TracePositionUpdate,
} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {
  DataHierarchyTreeNode,
  HierarchyTreeNode,
} from '@tree_node/hierarchy_tree_node';
import {
  PropertySource,
  PropertyTreeNode,
  PropertyValue,
} from '@tree_node/property_tree_node';
import {
  AbstractHierarchyViewerPresenter,
  NotifyHierarchyViewCallbackType,
} from '@ui/shared/hierarchy/abstract_hierarchy_viewer_presenter';
import {
  HierarchyPresenter,
  SelectedTree,
} from '@ui/shared/hierarchy/hierarchy_presenter';
import {UiHierarchyTreeNode} from '@ui/shared/hierarchy/ui_hierarchy_tree_node';
import {AddCrossTraceLinks} from '@ui/shared/operations/add_cross_trace_links';
import {PlaybackPresenter} from '@ui/shared/playback/playback_presenter';
import {
  SfCuratedProperties,
  SfLayerSummary,
  SfSummaryProperty,
} from '@ui/shared/properties/curated_properties';
import {PropertiesPresenter} from '@ui/shared/properties/properties_presenter';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {DisplayIdentifier} from '@ui/shared/rects/display_identifier';
import {
  RectLegendFactory,
  RectSpec,
  TraceRectType,
} from '@ui/shared/rects/rect_spec';
import {RectsPresenter} from '@ui/shared/rects/rects_presenter';
import {UiRect} from '@ui/shared/rects/ui_rect';
import {makeInputRects, makeUiRects} from '@ui/shared/rects/ui_rect_factory';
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
      'SfHierarchyOptions',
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
      'SfRectsOptions',
      {
        'ignoreRectShowState': makeIgnoreRectShowStateOption(),
        'showOnlyVisible': makeShowOnlyVisibleOption(),
      },
      this.store,
    ),
    (tree: HierarchyTreeNode) => {
      if (this.rectSpecs[this.rectSpecIndex].type === TraceRectType.LAYERS) {
        return makeUiRects(tree, this.viewCapturePackageNames);
      }
      return makeInputRects(tree, () => false);
    },
    (displays: UiRect[]) =>
      makeDisplayIdentifiers(displays, this.wmFocusedDisplayId),
    convertRectIdToLayerorDisplayName,
  );
  protected override propertiesPresenter: PropertiesPresenter;
  protected override playbackPresenter = new PlaybackPresenter(
    (event) => {
      return this.emitWinscopeEvent(event);
    },
    assertDefined(this.traces.getTrace(TraceType.SURFACE_FLINGER)),
  );
  protected override multiTraceType = undefined;

  private readonly crossTraceLinkResolver: CrossTraceLinkResolver;
  private readonly wmTrace: Trace<HierarchyTreeNode> | undefined;
  private readonly rectSpecs: RectSpec[] = [
    {
      type: TraceRectType.LAYERS,
      icon: TRACE_INFO[TraceType.SURFACE_FLINGER].icon,
      legend: RectLegendFactory.makeLegendForLayerRects(true),
    },
    {
      type: TraceRectType.INPUT_WINDOWS,
      icon: TRACE_INFO[TraceType.INPUT_EVENT_MERGED].icon,
      legend: RectLegendFactory.makeLegendForInputWindowRects(true),
    },
  ];

  private viewCapturePackageNames: string[] | undefined;
  private curatedProperties: SfCuratedProperties | undefined;
  private wmFocusedDisplayId: number | undefined;
  private rectSpecIndex = 0;
  private currPositionHasViewCapture = false;
  private readonly layerIdToName = new Map<number, string>();
  private layerIdToNodeId = new Map<bigint, string>();

  constructor(
    trace: Trace<HierarchyTreeNode>,
    traces: Traces,
    store: Readonly<Store>,
    notifyViewCallback: NotifyHierarchyViewCallbackType<UiData>,
  ) {
    super(trace, traces, store, notifyViewCallback, new UiData());
    this.uiData.allRectSpecs = this.rectSpecs;
    this.wmTrace = traces.getTrace(TraceType.WINDOW_MANAGER);

    this.propertiesPresenter = new PropertiesPresenter(
      createPersistentStoreProxy<UserOptions>(
        'SfPropertyOptions',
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
      ['a', 'type'],
    );

    this.crossTraceLinkResolver = new CrossTraceLinkResolver(
      this.crossTraceLinkDefs,
    );
  }

  async onPropagatePropertyClick(node: UiPropertyTreeNode) {
    const link = this.crossTraceLinkResolver.resolveLink(
      node.name,
      node.getValue(),
      node,
    );
    if (!link) {
      return;
    }
    const events = link.emitEvents(this.traces);
    for (const event of events) {
      if (
        event instanceof TabbedViewSwitchRequest &&
        event.newActiveTrace === this.trace
      ) {
        await this.handleNavigationMetadata(event.metadata);
      } else {
        await this.emitWinscopeEvent(event);
      }
    }
  }

  async onRectDoubleClick(rectId: string) {
    if (!this.viewCapturePackageNames || !this.currPositionHasViewCapture) {
      return;
    }
    const rectHasViewCapture = this.viewCapturePackageNames.some(
      (packageName) => rectId.includes(packageName),
    );
    if (!rectHasViewCapture) {
      return;
    }
    const newActiveTrace = assertDefined(
      this.traces.getTrace<HierarchyTreeNode>(TraceType.VIEW_CAPTURE),
    );
    await this.emitWinscopeEvent(
      new TabbedViewSwitchRequest(newActiveTrace, {'sfRectId': rectId}),
    );
  }

  override async onHighlightedNodeChange(item: UiHierarchyTreeNode) {
    await this.applyHighlightedNodeChange(item);
    this.updateCuratedProperties();
    this.refreshUIData();
  }

  override async onHighlightedIdChange(newId: string) {
    await this.applyHighlightedIdChange(newId);
    this.updateCuratedProperties();
    this.refreshUIData();
  }

  onRectTypeButtonClicked(type: TraceRectType) {
    this.rectSpecIndex = this.rectSpecs.findIndex((spec) => spec.type === type);
    const currentHierarchyTrees =
      this.hierarchyPresenter.getAllCurrentHierarchyTrees();
    if (currentHierarchyTrees) {
      this.rectsPresenter?.applyHierarchyTreesChange(currentHierarchyTrees);
    }
    this.refreshUIData();
  }

  protected override async onViewerSpecificWinscopeEvent(event: WinscopeEvent) {
    if (event instanceof ActiveTraceChanged) {
      await this.handleActiveTraceChanged(event);
    }
  }

  protected async handleActiveTraceChanged(event: ActiveTraceChanged) {
    await this.handleNavigationMetadata(event.metadata);
  }

  private async handleNavigationMetadata(
    metadata: TraceEntryMetadata | undefined,
  ) {
    const targetId = metadata?.['sfLayerId'];
    const targetName = metadata?.['sfLayerName'];
    if (targetId !== undefined) {
      try {
        const nodeId = this.layerIdToNodeId.get(BigInt(targetId.toString()));
        if (nodeId && this.getHighlightedItem() !== nodeId) {
          await this.onHighlightedIdChange(nodeId);
          return;
        }
      } catch {
        // swallow
      }
    }
    if (targetId !== undefined || targetName !== undefined) {
      await this.trySelectLayer(targetId, targetName);
    }
  }

  private async trySelectLayer(
    targetId: PropertyValue | undefined,
    targetName: PropertyValue | undefined,
  ) {
    const trees = this.hierarchyPresenter.getAllCurrentHierarchyTrees();
    if (!trees) {
      return;
    }
    for (const traceAndTrees of trees) {
      for (const tree of traceAndTrees.trees) {
        let isMatch: (node: HierarchyTreeNode) => boolean;
        if (targetName !== undefined) {
          isMatch = (node: HierarchyTreeNode) => node.name === targetName;
        } else {
          const target = assertDefined(targetId).toString();
          isMatch = (node: HierarchyTreeNode) =>
            node.getEagerPropertyByName('layerId')?.getValue()?.toString() ===
            target;
        }
        const targetNode = tree.findDfs(isMatch);
        if (!targetNode) {
          continue;
        }
        if (this.getHighlightedItem() !== targetNode.id) {
          await this.onHighlightedIdChange(targetNode.id);
        }
        return;
      }
    }
  }

  protected override getOverrideDisplayName(
    selected: SelectedTree,
  ): string | undefined {
    return selected.tree.isRoot()
      ? this.hierarchyPresenter
          .getCurrentHierarchyTreeNames(selected.trace)
          ?.at(0)
      : undefined;
  }

  protected override keepCalculated(tree: HierarchyTreeNode): boolean {
    return tree.isRoot();
  }

  protected override async initializeIfNeeded(event: TracePositionUpdate) {
    if (!this.viewCapturePackageNames) {
      const tracesVc = this.traces.getTraces(TraceType.VIEW_CAPTURE);
      const promisesPackageName = tracesVc.map(async (trace) => {
        const packageAndWindow = await trace.customQuery(
          CustomQueryType.VIEW_CAPTURE_METADATA,
        );
        return packageAndWindow.packageName;
      });
      this.viewCapturePackageNames = await Promise.all(promisesPackageName);
    }
    await this.setInitialWmActiveDisplay(event);

    if (this.layerIdToName.size === 0) {
      const sfTrace = assertDefined(
        this.traces.getTrace(TraceType.SURFACE_FLINGER),
      );
      const layersIdAndName = await sfTrace.customQuery(
        CustomQueryType.SF_LAYERS_ID_AND_NAME,
      );
      layersIdAndName.forEach((value) => {
        this.layerIdToName.set(value.id, value.name);
      });
    }
  }

  protected override async processDataAfterPositionUpdate(
    event: TracePositionUpdate,
  ): Promise<void> {
    if (this.playbackPresenter.isPlaying()) {
      this.hierarchyPresenter.setShowDiffAvailability(false);
    } else {
      this.updateCuratedProperties();
    }

    const vcTrace = this.traces.getTrace<HierarchyTreeNode>(
      TraceType.VIEW_CAPTURE,
    );
    if (!vcTrace) {
      return;
    }
    const vcEntry = findCorrespondingEntry(vcTrace, event.position);
    this.currPositionHasViewCapture = vcEntry !== undefined;
  }

  protected override refreshUIData() {
    this.uiData.curatedProperties = this.curatedProperties;
    this.uiData.rectSpec = this.rectSpecs[this.rectSpecIndex];
    this.refreshHierarchyViewerUiData();
  }

  private updateCuratedProperties() {
    const selectedHierarchyTree = this.hierarchyPresenter.getSelectedTree();
    const propertiesTree = this.propertiesPresenter.getPropertiesTree();

    if (selectedHierarchyTree && propertiesTree) {
      if (
        selectedHierarchyTree.tree.isRoot() ||
        selectedHierarchyTree.tree.name === 'WinscopeRecursiveLayerRoot'
      ) {
        this.curatedProperties = undefined;
      } else {
        this.layerIdToNodeId = this.makeLayerIdToNodeIdMap();
        this.curatedProperties = this.getCuratedProperties(
          selectedHierarchyTree.tree,
          propertiesTree,
        );
      }
    } else {
      this.curatedProperties = undefined;
    }
  }

  private makeLayerIdToNodeIdMap() {
    const layerIdToNodeId = new Map<bigint, string>();
    const tree =
      this.hierarchyPresenter.getAllCurrentHierarchyTrees()?.[0].trees[0];
    tree?.forEachNodeDfs((node) => {
      if (node.isRoot()) {
        return;
      }
      layerIdToNodeId.set(
        assertBigInt(node.getEagerPropertyByName('layerId')?.getValue()),
        node.id,
      );
    });
    return layerIdToNodeId;
  }

  private getCuratedProperties(
    hTree: DataHierarchyTreeNode,
    pTree: PropertyTreeNode,
  ): SfCuratedProperties {
    const inputWindowInfo = pTree.getChildByName('inputWindowInfo');
    const hasInputChannel =
      inputWindowInfo !== undefined &&
      inputWindowInfo.getAllChildren().length > 0;

    const cropLayerId = hasInputChannel
      ? assertDefined(
          inputWindowInfo.getChildByName('cropLayerId'),
        ).formattedValue()
      : '-1';

    const flags = assertDefined(pTree.getChildByName('flags'));

    const bufferTransform = pTree.getChildByName('bufferTransform');
    const bufferTransformTypeFlags =
      bufferTransform?.getChildByName('type')?.formattedValue() ?? 'null';

    const zOrderRelativeOfNode = assertDefined(
      pTree.getChildByName('zOrderRelativeOf'),
    );
    let relativeParent: string | SfLayerSummary =
      zOrderRelativeOfNode.formattedValue();
    if (relativeParent !== 'none') {
      relativeParent = this.getLayerSummary(
        assertDefined(hTree.getZParent()).id,
      );
    }

    const curated: SfCuratedProperties = {
      summary: this.getSummaryOfVisibility(pTree),
      flags: flags.formattedValue(),
      calcTransform: pTree.getChildByName('transform'),
      calcCrop: this.getRectPropertyValue(pTree, 'bounds'),
      finalBounds: assertDefined(
        pTree.getChildByName('screenBounds'),
      ).formattedValue(),
      reqTransform: pTree.getChildByName('requestedTransform'),
      bufferSize: assertDefined(
        pTree.getChildByName('activeBuffer'),
      ).formattedValue(),
      frameNumber: assertDefined(
        pTree.getChildByName('currFrame'),
      ).formattedValue(),
      bufferTransformType: bufferTransformTypeFlags,
      destinationFrame: assertDefined(
        pTree.getChildByName('destinationFrame'),
      ).formattedValue(),
      z: assertDefined(pTree.getChildByName('z')).formattedValue(),
      relativeParent,
      relativeChildren: hTree
        .getRelativeChildren()
        .map((c) => this.getLayerSummary(c.id)),
      calcColor: this.getColorPropertyValue(pTree, 'color'),
      calcShadowRadius: this.getPixelPropertyValue(pTree, 'shadowRadius'),
      calcCornerRadii: this.getCornerRadiiValue(
        pTree,
        'cornerRadii',
        'cornerRadius',
      ),
      calcCornerRadiusCrop: this.getRectPropertyValue(
        pTree,
        'cornerRadiusCrop',
      ),
      backgroundBlurRadius: this.getPixelPropertyValue(
        pTree,
        'backgroundBlurRadius',
      ),
      reqColor: this.getColorPropertyValue(pTree, 'requestedColor'),
      reqCornerRadii: this.getCornerRadiiValue(
        pTree,
        'requestedCornerRadii',
        'requestedCornerRadius',
      ),
      reqCrop: this.getRectPropertyValue(pTree, 'crop'),
      inputTransform: inputWindowInfo?.getChildByName('transform'),
      inputRegion: inputWindowInfo
        ?.getChildByName('touchableRegion')
        ?.formattedValue(),
      focusable: hasInputChannel
        ? assertDefined(
            inputWindowInfo.getChildByName('focusable'),
          ).formattedValue()
        : 'null',
      cropTouchRegionWithItem: cropLayerId,
      replaceTouchRegionWithCrop: hasInputChannel
        ? (inputWindowInfo
            .getChildByName('replaceTouchableRegionWithCrop')
            ?.formattedValue() ?? 'false')
        : 'false',
      inputConfig:
        inputWindowInfo?.getChildByName('inputConfig')?.formattedValue() ??
        'null',
      ignoreDestinationFrame:
        ((flags.getValue<number>() ?? 0) &
          LayerFlag.IGNORE_DESTINATION_FRAME) ===
        LayerFlag.IGNORE_DESTINATION_FRAME,
      hasInputChannel,
    };
    return curated;
  }

  private getSummaryOfVisibility(pTree: PropertyTreeNode): SfSummaryProperty[] {
    const summary: SfSummaryProperty[] = [];
    const visibilityReason = pTree.getChildByName('visibilityReason');
    if (visibilityReason && visibilityReason.getAllChildren().length > 0) {
      const reason = this.mapNodeArrayToString(
        visibilityReason.getAllChildren(),
      );
      summary.push({key: 'Invisible due to', simpleValue: reason});
    }

    const mapIdToSummary = (layer: PropertyTreeNode) => {
      const layerId = assertBigInt(layer.getValue());
      const nodeId = this.layerIdToNodeId.get(layerId);
      return this.getLayerSummary(assertString(nodeId));
    };

    const occludedBy = pTree.getChildByName('occludedBy')?.getAllChildren();
    if (occludedBy && occludedBy.length > 0) {
      summary.push({
        key: 'Occluded by',
        layerValues: occludedBy.map(mapIdToSummary),
        desc: 'Fully occluded by these opaque layers',
      });
    }

    const partiallyOccludedBy = pTree
      .getChildByName('partiallyOccludedBy')
      ?.getAllChildren();
    if (partiallyOccludedBy && partiallyOccludedBy.length > 0) {
      summary.push({
        key: 'Partially occluded by',
        layerValues: partiallyOccludedBy.map(mapIdToSummary),
        desc: 'Partially occluded by these opaque layers',
      });
    }

    const coveredBy = pTree.getChildByName('coveredBy')?.getAllChildren();
    if (coveredBy && coveredBy.length > 0) {
      summary.push({
        key: 'Covered by',
        layerValues: coveredBy.map((layer) => {
          const nodeId = this.layerIdToNodeId.get(
            assertBigInt(layer.getValue()),
          );
          return this.getLayerSummary(assertString(nodeId));
        }),
        desc: 'Partially or fully covered by these likely translucent layers',
      });
    }
    return summary;
  }

  private mapNodeArrayToString(nodes: readonly PropertyTreeNode[]): string {
    return nodes.map((reason) => reason.formattedValue()).join(', ');
  }

  private getLayerSummary(nodeId: string): SfLayerSummary {
    const parts = nodeId.split(' ');
    return {
      layerId: parts[0],
      nodeId,
      name: parts.slice(1).join(' '),
    };
  }

  private getPixelPropertyValue(tree: PropertyTreeNode, label: string): string {
    const propVal = assertDefined(tree.getChildByName(label)).formattedValue();
    return propVal !== 'null' ? `${propVal} px` : '0 px';
  }

  private getRectPropertyValue(tree: PropertyTreeNode, label: string): string {
    const propVal = assertDefined(tree.getChildByName(label)).formattedValue();
    return propVal !== 'null' ? propVal : EMPTY_OBJ_STRING;
  }

  private getColorPropertyValue(tree: PropertyTreeNode, label: string): string {
    const propVal = assertDefined(tree.getChildByName(label)).formattedValue();
    return propVal !== 'null' ? propVal : 'no color found';
  }

  private getCornerRadiiValue(
    tree: PropertyTreeNode,
    cornerRadiiLabel: string,
    cornerRadiusLabel: string,
  ): string {
    let [tl, tr, bl, br] = ['0', '0', '0', '0'];
    const radiiNode = assertDefined(tree.getChildByName(cornerRadiiLabel));
    const radii = radiiNode.getAllChildren();
    if (
      radii.length > 0 &&
      radii.every((r) => r.source !== PropertySource.DEFAULT)
    ) {
      radii.forEach((r) => {
        const value = r.formattedValue();
        switch (r.name) {
          case 'tl':
            tl = value;
            return;
          case 'tr':
            tr = value;
            return;
          case 'bl':
            bl = value;
            return;
          case 'br':
            br = value;
            return;
          default:
            throw new Error(
              `Encountered unexpected corner radius node: ${r.name}`,
            );
        }
      });
    } else {
      const rNode = tree.getChildByName(cornerRadiusLabel);
      const r = assertNumberOrUndefined(rNode?.getValue());
      if (r !== undefined && r > 0) {
        const rString = assertDefined(rNode).formattedValue();
        [tl, tr, bl, br] = [rString, rString, rString, rString];
      }
    }
    return `(${tl}, ${tr}, ${bl}, ${br})`;
  }

  private async setInitialWmActiveDisplay(event: TracePositionUpdate) {
    if (!this.wmTrace || this.wmFocusedDisplayId !== undefined) {
      return;
    }
    const wmEntry: HierarchyTreeNode | undefined =
      await findCorrespondingEntry<HierarchyTreeNode>(
        this.wmTrace,
        event.position,
      )?.getValue();
    if (wmEntry) {
      this.wmFocusedDisplayId = Number(
        assertBigInt(
          wmEntry
            .getEagerPropertyByName('focusedDisplayId')
            ?.getValue<bigint>(),
        ),
      );
    }
  }

  private get crossTraceLinkDefs(): CrossTraceLinkDef[] {
    return [
      new PropertyNameCrossTraceLink(
        ['zOrderRelativeOf', 'parent'],
        TraceType.SURFACE_FLINGER,
        'sfLayerId',
        this.layerIdToName,
        IS_VALID_SF_LAYER_ID,
        true,
      ),
      {
        match: (
          name: string,
          value: PropertyValue | undefined,
          node?: UiPropertyTreeNode,
        ) => {
          return (
            node !== undefined &&
            RELATIVES_REGEX.test(node.id) &&
            value !== undefined &&
            IS_VALID_SF_LAYER_ID(value)
          );
        },
        emitEvents: (
          traces: Traces,
          name: string,
          value: PropertyValue | undefined,
        ) => {
          const trace = traces.getTrace(TraceType.SURFACE_FLINGER);
          if (!trace || value === undefined) {
            return [];
          }
          return [new TabbedViewSwitchRequest(trace, {'sfLayerId': value})];
        },
        displayText: (name: string, value: PropertyValue | undefined) => {
          if (value === undefined) return undefined;
          return this.layerIdToName.get(Number(value));
        },
        displayAsTooltip: true,
      },
    ];
  }
}

export function makeDisplayIdentifiers(
  rects: UiRect[],
  focusedDisplayId?: number,
): DisplayIdentifier[] {
  const ids: DisplayIdentifier[] = [];

  const isActive = (display: UiRect) => {
    if (focusedDisplayId !== undefined) {
      return display.groupId === focusedDisplayId;
    }
    return display.isActiveDisplay;
  };

  rects.forEach((rect: UiRect) => {
    if (!rect.isDisplay) return;

    const displayId = rect.id.slice(10, rect.id.length);
    ids.push({
      displayId,
      groupId: rect.groupId,
      name: rect.label,
      isActive: isActive(rect),
    });
  });

  let offscreenDisplayCount = 0;
  rects.forEach((rect: UiRect) => {
    if (rect.isDisplay) return;

    if (!ids.find((identifier) => identifier.groupId === rect.groupId)) {
      offscreenDisplayCount++;
      const name =
        'Offscreen Display' +
        (offscreenDisplayCount > 1 ? ` ${offscreenDisplayCount}` : '');
      ids.push({displayId: -1, groupId: rect.groupId, name, isActive: false});
    }
  });

  return ids;
}

export function convertRectIdToLayerorDisplayName(id: string) {
  if (id.startsWith('Display')) return id.split('-').slice(1).join('-').trim();
  const idMinusStartLayerId = id.split(' ').slice(1).join(' ');
  const idSplittingEndLayerId = idMinusStartLayerId.split('#');
  return idSplittingEndLayerId
    .slice(0, idSplittingEndLayerId.length - 1)
    .join('#');
}

const IS_VALID_SF_LAYER_ID = (value: PropertyValue) => {
  const val = Number(value);
  return !isNaN(val) && val > 0;
};

const RELATIVES_REGEX = /\.relatives\.\d+$/;

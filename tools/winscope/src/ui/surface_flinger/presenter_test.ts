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
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {Store} from '@common/store/store';
import {Timestamp} from '@common/time/time';
import {getPerfettoTraceDescriptors} from '@compat/protobuf';
import {FileReaderSurfaceFlinger} from '@legacy_file_readers/surface_flinger/file_reader_surface_flinger';
import {parseAndConvertToPerfettoTrace} from '@legacy_file_readers/testing/fixture_utils';
import {WinscopeEvent} from '@messaging/winscope_event';
import {SetFormatters} from '@parsers/operations/set_formatters';
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {EMPTY_OBJ_STRING} from '@trace/formatters';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {ViewCaptureMetadataQuery} from '@trace_api/custom_queries/view_capture_metadata_query';
import {CustomQuery} from '@trace_api/custom_query';
import {TraceBuilder} from '@trace_api/testing/trace_builder';
import {makeEmptyTrace} from '@trace_api/testing/trace_test_helpers';
import {SfLayersIdAndNameQuery} from '@trace_api/custom_queries/sf_layers_id_and_name_query';
import {Trace} from '@trace_api/trace';
import {ActiveTraceChanged, TracePositionUpdate} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {makeIdMatchFilter, makeNodeFilter} from '@tree_node/helpers';
import {HierarchyTreeNode} from '@tree_node/hierarchy_tree_node';
import {PropertySource} from '@tree_node/property_tree_node';
import {HierarchyTreeBuilder} from '@tree_node/testing/hierarchy_tree_builder';
import {PropertyTreeBuilder} from '@tree_node/testing/property_tree_builder';
import {NotifyHierarchyViewCallbackType} from '@ui/shared/hierarchy/abstract_hierarchy_viewer_presenter';
import {AbstractHierarchyViewerPresenterTester} from '@ui/shared/hierarchy/testing/abstract_hierarchy_viewer_presenter_tester';
import {UiDataHierarchy} from '@ui/shared/hierarchy/ui_data_hierarchy';
import {UiHierarchyTreeNode} from '@ui/shared/hierarchy/ui_hierarchy_tree_node';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TraceRectType} from '@ui/shared/rects/rect_spec';
import {VISIBLE_CHIP} from '@ui/shared/user_input/chip';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {TabbedViewSwitchRequest} from '@ui/shared/viewers/tabbed_view_events';

import {Presenter} from './presenter';
import {UiData} from './ui_data';

class PresenterSurfaceFlingerTest extends AbstractHierarchyViewerPresenterTester<UiData> {
  private traceSf: Trace<HierarchyTreeNode> | undefined;
  private positionUpdate: TracePositionUpdate | undefined;
  private secondPositionUpdate: TracePositionUpdate | undefined;
  private selectedTree: UiHierarchyTreeNode | undefined;
  private selectedTreeAfterPositionUpdate: UiHierarchyTreeNode | undefined;

  override readonly shouldExecuteRectTests = true;
  override readonly shouldExecuteSimplifyNamesTest = true;
  override readonly shouldExecutePlaybackTests = true;
  override readonly keepCalculatedPropertiesInChild = false;
  override readonly keepCalculatedPropertiesInRoot = true;
  override readonly expectedHierarchyOpts = {
    showDiff: {
      name: 'Show diff',
      enabled: false,
      isUnavailable: true,
    },
    showOnlyVisible: {
      name: 'Show only',
      chip: VISIBLE_CHIP,
      enabled: false,
    },
    simplifyNames: {
      name: 'Simplify names',
      enabled: true,
    },
    flat: {
      name: 'Flat',
      enabled: false,
    },
    keyNavigation: {
      name: 'Use key nav',
      enabled: false,
      tooltip:
        'If enabled, use L/R arrow keys to navigate the hierarchy. Press Enter to enable, press Esc to disable.',
    },
  };
  override readonly expectedPropertiesOpts = {
    showDiff: {
      name: 'Show diff',
      enabled: false,
      isUnavailable: true,
    },
    showDefaults: {
      name: 'Show defaults',
      enabled: false,
      tooltip: `If checked, shows the value of all properties.
Otherwise, hides all properties whose value is
the default for its data type.`,
    },
  };
  override readonly expectedRectsOpts = {
    ignoreRectShowState: {
      name: 'Ignore',
      icon: 'visibility',
      enabled: false,
    },
    showOnlyVisible: {
      name: 'Show only',
      chip: VISIBLE_CHIP,
      enabled: false,
    },
  };

  override readonly rectIndex = 15;
  override readonly expectedInitialRectSpec = {
    type: TraceRectType.LAYERS,
    icon: TRACE_INFO[TraceType.SURFACE_FLINGER].icon,
    legend: [
      {
        fill: '#c8e8b7',
        desc: 'Visible',
        border: 'var(--default-text-color)',
        showInWireFrameMode: false,
      },
      {
        fill: '#dcdcdc',
        desc: 'Not visible',
        border: 'var(--default-text-color)',
        showInWireFrameMode: false,
      },
      {
        fill: 'var(--selected-element-color)',
        desc: 'Selected',
        border: 'var(--default-text-color)',
        showInWireFrameMode: true,
      },
      {
        fill: '#ad42f5',
        desc: 'Has view content',
        border: 'var(--default-text-color)',
        showInWireFrameMode: false,
      },
      {border: '#ffc24b', desc: 'Pinned', showInWireFrameMode: true},
      {border: '#b34a24', desc: 'Pinned', showInWireFrameMode: true},
    ],
  };
  readonly expectedInputWindowsSpec = {
    type: TraceRectType.INPUT_WINDOWS,
    icon: TRACE_INFO[TraceType.INPUT_EVENT_MERGED].icon,
    legend: [
      {
        fill: '#c8e8b7',
        desc: 'Visible and touchable',
        border: 'var(--default-text-color)',
        showInWireFrameMode: false,
      },
      {
        fill: '#dcdcdc',
        desc: 'Not visible',
        border: 'var(--default-text-color)',
        showInWireFrameMode: false,
      },
      {
        fill: '',
        border: 'var(--default-text-color)',
        desc: 'Visible but not touchable',
        showInWireFrameMode: false,
      },
      {
        fill: 'var(--selected-element-color)',
        desc: 'Selected',
        border: 'var(--default-text-color)',
        showInWireFrameMode: true,
      },
      {border: '#ffc24b', desc: 'Pinned', showInWireFrameMode: true},
      {border: '#b34a24', desc: 'Pinned', showInWireFrameMode: true},
    ],
  };
  override readonly treeNodeLongName =
    'com.google.android.apps.maps/com.google.android.maps.LimitedMapsActivity#630';
  override readonly treeNodeShortName =
    'com.google.(...).LimitedMapsActivity#630';

  override async setUpTestEnvironment(): Promise<void> {
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    const parser = await parseAndConvertToPerfettoTrace(
      'traces/elapsed_and_real_timestamp/SurfaceFlinger_multidisplay.pb',
      [FileReaderSurfaceFlinger.createInstance],
    );

    const sfLayersIdAndName = await parser.customQuery(
      new SfLayersIdAndNameQuery()
    );

    this.traceSf = new TraceBuilder<HierarchyTreeNode>()
      .setType(TraceType.SURFACE_FLINGER)
      .setEntries([
        await parser.getEntry(0),
        await parser.getEntry(1),
        await parser.getEntry(2),
      ])
      .build();
    spyOn(this.traceSf, 'customQuery').and.returnValue(Promise.resolve(sfLayersIdAndName));

    const firstEntry = this.traceSf.getEntry(0);
    this.positionUpdate = TracePositionUpdate.fromTraceEntry(firstEntry);
    this.secondPositionUpdate = TracePositionUpdate.fromTraceEntry(
      this.traceSf.getEntry(1),
    );

    const firstEntryDataTree = await firstEntry.getValue();

    const layer = assertDefined(
      firstEntryDataTree.findDfs(
        makeIdMatchFilter(
          '576 com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576',
        ),
      ),
    );
    const selectedTreeParent = UiHierarchyTreeNode.from(
      assertDefined(layer.getZParent()),
    );
    this.selectedTree = assertDefined(
      selectedTreeParent.getChildByName(
        'com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576',
      ),
    );

    const treeAfterPositionUpdateParent = UiHierarchyTreeNode.from(
      assertDefined(
        firstEntryDataTree
          .findDfs(
            makeIdMatchFilter(
              '630 com.google.android.apps.maps/com.google.android.maps.LimitedMapsActivity#630',
            ),
          )
          ?.getZParent(),
      ),
    );
    this.selectedTreeAfterPositionUpdate = assertDefined(
      treeAfterPositionUpdateParent.getChildByName(
        'com.google.android.apps.maps/com.google.android.maps.LimitedMapsActivity#630',
      ),
    );
    const rect = assertDefined(
      this.selectedTreeAfterPositionUpdate.getRects().at(0),
    );
    Object.assign(rect, {isVisible: false});
  }

  override createPresenterWithEmptyTrace(
    callback: NotifyHierarchyViewCallbackType<UiData>,
  ): Presenter {
    const trace = makeEmptyTrace<HierarchyTreeNode>(TraceType.SURFACE_FLINGER);
    const traces = new Traces();
    traces.addTrace(trace);
    return new Presenter(trace, traces, new InMemoryStorage(), callback);
  }

  override createPresenter(
    callback: NotifyHierarchyViewCallbackType<UiData>,
    store: Store,
  ): Presenter {
    const traces = new Traces();
    const traceSf = assertDefined(this.traceSf);
    traces.addTrace(traceSf);
    return new Presenter(traceSf, traces, store, callback);
  }

  override getPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.positionUpdate);
  }

  override getSecondPositionUpdate(): TracePositionUpdate {
    return assertDefined(this.secondPositionUpdate);
  }

  override getSelectedTree(): UiHierarchyTreeNode {
    return assertDefined(this.selectedTree);
  }

  override getSelectedTreeAfterPositionUpdate(): UiHierarchyTreeNode {
    return assertDefined(this.selectedTree);
  }

  override executePropertiesChecksAfterPositionUpdate(uiData: UiDataHierarchy) {
    const parent = uiData.propertyNodes?.find((r) => r.node.name === 'parent');
    expect(parent?.node?.formattedValue()).toBe('319');
    expect(parent?.node?.getTooltip()).toBe(
      '574ff33 com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#319',
    );
    expect(
      uiData.propertyNodes
        ?.find((r) => r.node.name === 'screenBounds')
        ?.node?.formattedValue(),
    ).toBe('(0, 0) - (1080, 600)');
    expect(
      uiData.propertyNodes
        ?.find((r) => r.node.name === 'damageRegion')
        ?.node?.formattedValue(),
    ).toBe('SkRegion((0, 0, 1080, 600))');
    expect(uiData.displays?.at(0)).toEqual({
      displayId: '4619827259835644672',
      groupId: 0,
      name: 'EMU_display_0',
      isActive: true,
    });
    expect(assertDefined((uiData as UiData).curatedProperties).flags).toEqual(
      'ENABLE_BACKPRESSURE (0x100)',
    );
    expect((uiData as UiData).rectSpec).toEqual(this.expectedInitialRectSpec);
    expect((uiData as UiData).allRectSpecs).toEqual([
      this.expectedInitialRectSpec,
      this.expectedInputWindowsSpec,
    ]);
  }

  override executePropertiesChecksAfterSecondPositionUpdate(
    uiData: UiDataHierarchy,
  ) {
    expect(
      uiData.propertyNodes?.find((r) => r.node.name === 'damageRegion'),
    ).toBeUndefined();
  }

  override executeSpecializedChecksForPropertiesFromRect(
    uiData: UiDataHierarchy,
  ) {
    const curatedProperties = assertDefined(
      (uiData as UiData).curatedProperties,
    );
    expect(curatedProperties.flags).toEqual(
      'OPAQUE | ENABLE_BACKPRESSURE (0x102)',
    );
    expect(curatedProperties.summary).toEqual([
      {
        key: 'Covered by',
        desc: 'Partially or fully covered by these likely translucent layers',
        layerValues: [
          {
            layerId: '174',
            nodeId: '174 BottomCarSystemBar#174',
            name: 'BottomCarSystemBar#174',
          },
          {
            layerId: '164',
            nodeId: '164 TopCarSystemBar#164',
            name: 'TopCarSystemBar#164',
          },
          {
            layerId: '576',
            nodeId:
              '576 com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576',
            name: 'com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576',
          },
        ],
      },
    ]);
  }

  override executeSpecializedTests() {
    describe('Specialized tests', () => {
      const layer576NodeId =
        '576 com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576';

      let presenter: Presenter;
      let uiData: UiData;
      let userNotifierChecker: UserNotifierChecker;

      beforeAll(async () => {
        userNotifierChecker = new UserNotifierChecker();
        await this.setUpTestEnvironment();
      });

      beforeEach(() => {
        const notifyViewCallback = (newData: UiData) => {
          uiData = newData;
        };
        presenter = this.createPresenter(
          notifyViewCallback as NotifyHierarchyViewCallbackType<UiData>,
          new InMemoryStorage(),
        );
      });

      afterEach(() => {
        userNotifierChecker.expectNone();
        userNotifierChecker.reset();
      });

      it('handles displays with no visible layers', async () => {
        await presenter?.onAppEvent(assertDefined(this.positionUpdate));
        expect(uiData?.displays?.length).toBe(5);
        // we want the displays to be sorted by name
        expect(uiData?.displays).toEqual([
          {
            displayId: '4619827259835644672',
            groupId: 0,
            name: 'EMU_display_0',
            isActive: true,
          },
          {
            displayId: '4619827551948147201',
            groupId: 2,
            name: 'EMU_display_1',
            isActive: true,
          },
          {
            displayId: '4619827540095559171',
            groupId: 4,
            name: 'EMU_display_3',
            isActive: true,
          },
          {
            displayId: '4619827124781842690',
            groupId: 3,
            name: 'EMU_display_2',
            isActive: true,
          },
          {
            displayId: '-6917529027396583932',
            groupId: 5,
            name: 'ClusterOsDouble-VD',
            isActive: false,
          },
        ]);
      });

      it('uses WM focused display id to determine active display', async () => {
        const traces = new Traces();
        const traceSf = assertDefined(this.traceSf);
        const traceWm = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.WINDOW_MANAGER)
          .setEntries([
            new HierarchyTreeBuilder()
              .setId('WindowManagerState entry')
              .setName('root')
              .setProperties({focusedDisplayId: 3n})
              .build(),
          ])
          .build();
        traces.addTrace(traceSf);
        traces.addTrace(traceWm);
        const notifyViewCallback = (newData: UiData) => {
          uiData = newData;
        };
        const presenter = new Presenter(
          traceSf,
          traces,
          new InMemoryStorage(),
          notifyViewCallback,
        );
        const positionUpdate = TracePositionUpdate.fromTraceEntry(
          traceSf.getEntry(0),
        );
        await presenter.onAppEvent(positionUpdate);
        expect(uiData?.displays[0]).toEqual({
          displayId: '4619827259835644672',
          groupId: 0,
          name: 'EMU_display_0',
          isActive: false,
        });
      });

      it('updates view capture package names', async () => {
        await createPresenterWithViewCapture(assertDefined(this.traceSf));
        expect(
          uiData.rectsToDraw.filter((rect) => rect.hasContent).length,
        ).toBe(1);
      });

      it('handles rect double click if view capture trace present', async () => {
        const [presenter, traceVc] = await createPresenterWithViewCapture(
          assertDefined(this.traceSf),
        );
        const spy = jasmine.createSpy();
        presenter.setEmitEvent(spy);

        await presenter.onRectDoubleClick('not in package');
        expect(spy).not.toHaveBeenCalled();
        await presenter.onRectDoubleClick('com.android.car.carlauncher');
        expect(spy).toHaveBeenCalledOnceWith(
          new TabbedViewSwitchRequest(traceVc, {
            'sfRectId': 'com.android.car.carlauncher',
          }),
        );
      });

      it('handles rect double click if view capture trace present but no corresponding entry for current position', async () => {
        const traceSf = assertDefined(this.traceSf);
        const [presenter] = await createPresenterWithViewCapture(
          traceSf,
          traceSf.getEntry(2).getTimestamp().add(1000000n),
        );
        const spy = jasmine.createSpy();
        presenter.setEmitEvent(spy);
        await presenter.onRectDoubleClick('com.android.car.carlauncher');
        expect(spy).not.toHaveBeenCalled();
      });

      it('robust to rect double click if view capture trace not present', async () => {
        const spy = jasmine.createSpy();
        presenter.setEmitEvent(spy);
        await presenter.onRectDoubleClick('not in package');
        expect(spy).not.toHaveBeenCalled();
      });

      it('keeps alpha and transform type regardless of show/hide defaults', async () => {
        const treeForAlphaCheck = this.getSelectedTree();
        const treeForTransformCheck = this.getSelectedTreeAfterPositionUpdate();
        await presenter.onAppEvent(this.getPositionUpdate());
        await checkColorAndTransform(treeForAlphaCheck, treeForTransformCheck);
        await presenter.onPropertiesUserOptionsChange({
          'showDefaults': {name: '', enabled: true},
        });
        await checkColorAndTransform(treeForAlphaCheck, treeForTransformCheck);
      });

      it('clears curated properties on position update if no properties tree found', async () => {
        const trace = assertDefined(this.traceSf);
        await presenter.onAppEvent(
          TracePositionUpdate.fromTraceEntry(trace.getEntry(2)),
        );

        await presenter.onHighlightedIdChange(
          '744 1d30e3b VolumeDialogImpl#744',
        );
        expect(uiData.propertyNodes).toBeDefined();
        expect(uiData.curatedProperties).toBeDefined();

        await presenter.onAppEvent(assertDefined(this.positionUpdate));
        expect(uiData.propertyNodes).toBeUndefined();
        expect(uiData.curatedProperties).toBeUndefined();
      });

      it('updates zOrderRelativeOf formatter and rel-z curated properties correctly', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());

        const nodeWithRelZChild = this.getSelectedTree();
        const filter = makeNodeFilter(
          new TextFilter(
            '626 SurfaceView[com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher]#626',
          ).getFilterPredicate(),
        );
        const nodeWithRelZParent = assertDefined(
          assertDefined(uiData.hierarchyNodes).find((row) => filter(row.node)),
        ).node;

        await presenter.onHighlightedNodeChange(nodeWithRelZChild);
        const secondRelZChildName =
          'Background for SurfaceView[com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher]#628';
        expect(uiData.curatedProperties?.relativeParent).toBe('none');
        expect(uiData.curatedProperties?.relativeChildren).toEqual([
          {
            layerId: '626',
            nodeId: nodeWithRelZParent.id,
            name: nodeWithRelZParent.name,
          },
          {
            layerId: '628',
            nodeId: '628 ' + secondRelZChildName,
            name: secondRelZChildName,
          },
        ]);
        checkTooltip('zOrderRelativeOf', '');

        await presenter.onHighlightedNodeChange(nodeWithRelZParent);
        expect(uiData.curatedProperties?.relativeParent).toEqual({
          layerId: '576',
          nodeId: nodeWithRelZChild.id,
          name: nodeWithRelZChild.name,
        });
        expect(uiData.curatedProperties?.relativeChildren).toEqual([]);
        checkTooltip(
          'zOrderRelativeOf',
          'com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#576',
        );
      });

      it('sets properties tree but no curated properties for root node', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        await presenter.onHighlightedIdChange(
          assertDefined(uiData.hierarchyNodes?.at(0)).node.id,
        );
        expect(uiData.propertyNodes?.at(0)?.node.getDisplayName()).toEqual(
          '1970-01-01, 00:00:00.000',
        );
        expect(uiData.curatedProperties).toBeUndefined();
      });

      it('sets properties tree but no curated properties for recursive root node', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        const hierarchyNodes = assertDefined(uiData.hierarchyNodes);
        Object.assign(hierarchyNodes[1].node, {
          name: 'WinscopeRecursiveLayerRoot',
        });
        await presenter.onHighlightedNodeChange(hierarchyNodes[1].node);
        expect(uiData.propertyNodes?.length).toBeGreaterThan(0);
        expect(uiData.curatedProperties).toBeUndefined();
      });

      it('formats summary, color, pixel and crop correctly in curated properties', async () => {
        const layer1Props = getPropertiesForCuratedPanel(1n);
        Object.assign(layer1Props, {
          occludedBy: [0n],
          partiallyOccludedBy: [2n],
          coveredBy: [3n],
          destinationFrame: {left: 0, right: 1, top: 0, bottom: 1},
          color: {r: 0, g: 0, b: 0, a: 1},
          shadowRadius: 1,
          cornerRadii: {tl: 1, tr: 2, br: 4},
          crop: {left: 0, top: 0, right: 1, bottom: 2},
          requestedCornerRadius: 5,
        });

        const layer2Props = getPropertiesForCuratedPanel(2n);
        Object.assign(layer2Props, {
          cornerRadius: 6,
          cornerRadii: {tl: 0, tr: 0, bl: 0, br: 0},
          requestedCornerRadii: {bl: 3},
        });

        const tree = new HierarchyTreeBuilder()
          .setRootNodeFormatter(new SetFormatters())
          .setId('LayerTraceEntry')
          .setName('root')
          .setChildren([
            {
              id: '1',
              name: 'layer1',
              properties: layer1Props,
            },
            {
              id: '0',
              name: 'layer0',
              properties: getPropertiesForCuratedPanel(0n),
            },
            {
              id: '2',
              name: 'layer2',
              properties: layer2Props,
            },
            {
              id: '3',
              name: 'layer3',
              properties: {layerId: 3n},
            },
          ])
          .build();
        const traces = new Traces();
        const traceSf = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.SURFACE_FLINGER)
          .setEntries([tree])
          .build();
        spyOn(traceSf, 'customQuery').and.returnValue(Promise.resolve([
            {id: 0, name: 'layer0'},
            {id: 1, name: 'layer1'},
            {id: 2, name: 'layer2'},
            {id: 3, name: 'layer3'},
        ]));
        const cornerRadii = (await traceSf.getEntry(0).getValue())
          .getChildByName('layer2')
          ?.getEagerPropertyByName('cornerRadii');
        cornerRadii?.getAllChildren().forEach((child) => {
          Object.assign(child, {source: PropertySource.DEFAULT});
        });
        traces.addTrace(traceSf);
        const notifyViewCallback = (newData: UiData) => {
          uiData = newData;
        };
        const presenter = new Presenter(
          traceSf,
          traces,
          new InMemoryStorage(),
          notifyViewCallback,
        );
        const positionUpdate = TracePositionUpdate.fromTraceEntry(
          traceSf.getEntry(0),
        );
        await presenter.onAppEvent(positionUpdate);
        await presenter.onHighlightedIdChange(
          assertDefined(tree.getChildByName('layer1')).id,
        );
        let properties = assertDefined(uiData.curatedProperties);
        expect(properties.summary).toEqual([
          {
            key: 'Occluded by',
            desc: 'Fully occluded by these opaque layers',
            layerValues: [{layerId: '0', nodeId: '0 layer0', name: 'layer0'}],
          },
          {
            key: 'Partially occluded by',
            desc: 'Partially occluded by these opaque layers',
            layerValues: [{layerId: '2', nodeId: '2 layer2', name: 'layer2'}],
          },
          {
            key: 'Covered by',
            desc: 'Partially or fully covered by these likely translucent layers',
            layerValues: [{layerId: '3', nodeId: '3 layer3', name: 'layer3'}],
          },
        ]);
        expect(properties.calcColor).toBe('#000000ff (0, 0, 0), alpha: 1');
        expect(properties.reqColor).toBe('no color found');
        expect(properties.calcShadowRadius).toBe('1 px');
        expect(properties.calcCornerRadii).toBe('(1, 2, 0, 4)');
        expect(properties.destinationFrame).toBe('(0, 0) - (1, 1)');
        expect(properties.calcCrop).toEqual(EMPTY_OBJ_STRING);
        expect(properties.reqCrop).toBe('(0, 0) - (1, 2)');
        expect(properties.reqCornerRadii).toBe('(5, 5, 5, 5)');

        await presenter.onHighlightedIdChange(
          assertDefined(tree.getChildByName('layer0')).id,
        );
        properties = assertDefined(uiData.curatedProperties);
        expect(properties.calcCornerRadii).toBe('(0, 0, 0, 0)');
        expect(properties.reqCornerRadii).toBe('(0, 0, 0, 0)');

        await presenter.onHighlightedIdChange(
          assertDefined(tree.getChildByName('layer2')).id,
        );
        properties = assertDefined(uiData.curatedProperties);
        expect(properties.calcCornerRadii).toBe('(6, 6, 6, 6)');
        expect(properties.reqCornerRadii).toBe('(0, 0, 3, 0)');
      });

      it('draws input windows', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        expect(uiData.rectsToDraw.length).toBe(27);
        expect(uiData.rectsToDraw[6].label).toEqual(
          'Bounds for - com.android.car.carlauncher/com.android.car.carlauncher.CarLauncher#577',
        );
        presenter.onRectTypeButtonClicked(TraceRectType.INPUT_WINDOWS);
        expect(uiData.rectsToDraw.length).toBe(14);
        expect(uiData.rectsToDraw[6].label).toEqual(
          'com.google.android.apps.maps/com.google.android.maps.LimitedMapsActivity#630',
        );
        expect(uiData.rectSpec).toEqual(this.expectedInputWindowsSpec);
        expect(uiData.allRectSpecs).toEqual([
          this.expectedInitialRectSpec,
          this.expectedInputWindowsSpec,
        ]);
      });

      it('selects layer by ID on ActiveTraceChanged (string id)', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        await checkActiveTraceChangedHandled(
          '576',
          assertDefined(this.traceSf),
        );
      });

      it('selects layer by ID on ActiveTraceChanged (number id)', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        await checkActiveTraceChangedHandled(576, assertDefined(this.traceSf));
      });

      it('preserves selection on ActiveTraceChanged if already selected', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        await presenter.onHighlightedIdChange(layer576NodeId);

        const activeTraceChanged = new ActiveTraceChanged(
          assertDefined(this.traceSf),
          {'sfLayerId': 576},
        );
        spyOn(presenter, 'onHighlightedIdChange').and.callThrough();
        await presenter.onAppEvent(activeTraceChanged);
        expect(presenter.onHighlightedIdChange).not.toHaveBeenCalled();
        expect(uiData.highlightedItem).toEqual(layer576NodeId);
      });

      it('propagates property click for valid layer ID', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        const node = UiPropertyTreeNode.from(
          new PropertyTreeBuilder()
            .setRootId('Layer')
            .setName('parent')
            .setValue(576)
            .build(),
        );
        await checkPropertyPropagated(node, layer576NodeId);
      });

      it('does not propagate property click for invalid layer ID', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        const node = UiPropertyTreeNode.from(
          new PropertyTreeBuilder()
            .setRootId('Layer')
            .setName('zOrderRelativeOf')
            .setValue(-1)
            .build(),
        );
        await checkPropertyPropagated(node, '');
      });

      it('propagates property click for relatives child', async () => {
        await presenter.onAppEvent(this.getPositionUpdate());
        const relativesNode = new PropertyTreeBuilder()
          .setRootId('Layer')
          .setName('relatives')
          .setChildren([{name: '0', value: 576}])
          .build();
        const uiRelatives = UiPropertyTreeNode.from(relativesNode);
        const uiNode = assertDefined(uiRelatives.getChildByName('0'));
        await checkPropertyPropagated(uiNode, layer576NodeId);
      });

      async function checkColorAndTransform(
        treeForAlphaCheck: UiHierarchyTreeNode,
        treeForTransformCheck: UiHierarchyTreeNode,
      ) {
        await presenter.onHighlightedNodeChange(treeForAlphaCheck);
        expect(
          uiData.propertyNodes
            ?.find((r) => r.node.name === 'color')
            ?.node.formattedValue(),
        ).toEqual(`${EMPTY_OBJ_STRING}, alpha: 1`);

        await presenter.onHighlightedNodeChange(treeForTransformCheck);
        expect(
          uiData.propertyNodes
            ?.find((r) => r.node.name === 'requestedTransform')
            ?.node?.formattedValue(),
        ).toBe('IDENTITY');
      }

      async function createPresenterWithViewCapture(
        traceSf: Trace<HierarchyTreeNode>,
        timestamp?: Timestamp,
      ): Promise<[Presenter, Trace<HierarchyTreeNode>]> {
        const builder = new TraceBuilder<HierarchyTreeNode>()
          .setType(TraceType.VIEW_CAPTURE)
          .setEntries([
            new HierarchyTreeBuilder()
              .setId('vc id')
              .setName('vc node')
              .build(),
            new HierarchyTreeBuilder()
              .setId('vc id 2')
              .setName('vc node')
              .build(),
          ]);
        if (timestamp) {
          builder.setTimestamps([timestamp, timestamp]);
        }
        const traceVc = builder.build();
        spyOn(traceVc, 'customQuery').and.callFake(
          async <Q>(query: CustomQuery<Q>) => {
            if (query instanceof ViewCaptureMetadataQuery) {
              return {
                packageName: 'com.android.car.carlauncher',
                windowName: 'not_used',
              } as unknown as Q;
            }
            return undefined as unknown as Q;
          },
        );
        const traces = new Traces();

        traces.addTrace(traceSf);
        traces.addTrace(traceVc);
        const notifyViewCallback = (newData: UiData) => {
          uiData = newData;
        };
        const presenter = new Presenter(
          traceSf,
          traces,
          new InMemoryStorage(),
          notifyViewCallback as NotifyHierarchyViewCallbackType<UiData>,
        );

        const firstEntry = traceSf.getEntry(0);
        const positionUpdate = TracePositionUpdate.fromTraceEntry(firstEntry);

        await presenter.onAppEvent(positionUpdate);
        return [presenter, traceVc];
      }

      function getPropertiesForCuratedPanel(layerId: bigint) {
        return {
          layerId,
          flags: null,
          zOrderRelativeOf: null,
          bounds: null,
          screenBounds: null,
          activeBuffer: null,
          currFrame: null,
          destinationFrame: null,
          z: null,
          color: null,
          shadowRadius: null,
          cornerRadii: null,
          cornerRadius: null,
          cornerRadiusCrop: null,
          backgroundBlurRadius: null,
          crop: null,
          requestedColor: null,
          requestedCornerRadii: null,
          requestedCornerRadius: null,
        };
      }

      function checkTooltip(name: string, tooltip: string) {
        expect(
          uiData.propertyNodes
            ?.find((r) => r.node.name === name)
            ?.node?.getTooltip(),
        ).toBe(tooltip);
      }

      async function checkActiveTraceChangedHandled(
        layerId: number | string,
        trace: Trace<HierarchyTreeNode>,
      ) {
        expect(uiData.highlightedItem).toEqual('');
        const activeTraceChanged = new ActiveTraceChanged(trace, {
          'sfLayerId': layerId,
        });
        await presenter.onAppEvent(activeTraceChanged);
        expect(uiData.highlightedItem).toEqual(layer576NodeId);
      }

      async function checkPropertyPropagated(
        node: UiPropertyTreeNode,
        highlightedItem: string,
      ) {
        let emittedEvent: WinscopeEvent | undefined;
        presenter.setEmitEvent((event) => {
          emittedEvent = event;
          return Promise.resolve();
        });
        await presenter.onPropagatePropertyClick(node);
        expect(emittedEvent).toBeUndefined();
        expect(uiData.highlightedItem).toEqual(highlightedItem);
      }
    });
  }
}

describe('PresenterSurfaceFlinger', () => {
  new PresenterSurfaceFlingerTest().execute();
});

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

import {CdkMenuModule} from '@angular/cdk/menu';
import {OverlayModule} from '@angular/cdk/overlay';
import {afterNextRender, ChangeDetectorRef, Component, computed, effect, inject, input, NgZone, signal, Signal, viewChild, ViewContainerRef} from '@angular/core';
import {FormControl, ReactiveFormsModule, ValidationErrors, Validators,} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatTabsModule} from '@angular/material/tabs';
import {MatTooltipModule} from '@angular/material/tooltip';
import {AngularViewer} from '@app/shared/angular_viewer';
import {assertDefined} from '@common/assert';
import {MouseEventButton} from '@common/mouse_event_button';
import {Store} from '@common/store/store';
import {getLogger} from '@compat/logging';
import {Analytics} from '@logging/analytics';
import {WinscopeEvent} from '@messaging/winscope_event';
import {EmitEvent, WinscopeEventEmitter,} from '@messaging/winscope_event_emitter';
import {WinscopeEventListener} from '@messaging/winscope_event_listener';
import {PropertyValue} from '@tree_node/property_tree_node';
import {ActiveTraceChanged, TraceEntryMetadata} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';
import {ExportToCsvRequest, FilterPresetApplyRequest, FilterPresetSaveRequest,} from '@ui/shared/events/misc_events';
import {GlobalTabSwitchRequest, TabbedViewSwitched, TabbedViewSwitchRequest,} from '@ui/shared/viewers/tabbed_view_events';
import {ViewType} from '@ui/shared/viewers/viewer';
import {ParsingErrorType} from '@ui/trace_loading/parsing_error_type';

interface Tab {
  addedToDom: boolean;
  isTooltipStable: boolean;
  viewer: AngularViewer;
}

const OVERLAY_CONTAINER: string = 'overlayContainer';
const TRACE_VIEW_CONTENT_CONTAINER: string = 'traceViewContentContainer';

/**
 * A component for displaying the trace view.
 */
@Component({
  selector: 'trace-view',
  standalone: true,
  imports: [
    MatTabsModule,
    MatTooltipModule,
    MatIconModule,
    OverlayModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
    MatDividerModule,
    CdkMenuModule,
  ],
  templateUrl: './trace_view_component.ng.html',
  styleUrls: ['trace_view_component.scss'],
})
export class TraceViewComponent implements WinscopeEventEmitter,
                                           WinscopeEventListener {
  readonly viewers = input.required<readonly AngularViewer[]>();
  readonly store = input.required<Store>();
  readonly traceTypesWithParsingErrors =
      input<Map<TraceType, readonly ParsingErrorType[]>>(new Map());

  readonly overlayContainer: Signal<ViewContainerRef> =
      viewChild.required(OVERLAY_CONTAINER, {
        read: ViewContainerRef,
      });
  readonly traceViewContentContainer: Signal<ViewContainerRef> =
      viewChild.required(
          TRACE_VIEW_CONTENT_CONTAINER,
          {read: ViewContainerRef},
      );

  private readonly allFilterPresets = signal<string[]>([]);
  private readonly currentActiveTab = signal<Tab|undefined>(undefined);
  private readonly viewInitialized = signal(false);

  TRACE_INFO = TRACE_INFO;
  readonly tabs = signal<Tab[]>([]);
  readonly isFilterPresetsPanelOpen = signal(false);
  filterPresetNameControl = new FormControl(
      '',
      Validators.compose([
        Validators.required,
        (control: FormControl) => this.validateFilterPresetName(
            control,
            this.allFilterPresets(),
            (input: string) => this.makeFilterPresetName(
                input,
                assertDefined(this.getCurrentTabTraceType()),
                ),
            ),
      ]),
  );

  private getCurrentTabTraceType = computed<TraceType|undefined>(() => {
    return this.currentActiveTab()?.viewer.getTraces().at(0)?.type;
  });

  readonly currentTabHasFilterPresets = computed(() => {
    const currentTabTraceType = this.getCurrentTabTraceType();
    return (currentTabTraceType !== undefined && [
      TraceType.SURFACE_FLINGER,
      TraceType.WINDOW_MANAGER,
      TraceType.INPUT_METHOD_CLIENTS,
      TraceType.INPUT_METHOD_MANAGER_SERVICE,
      TraceType.INPUT_METHOD_SERVICE,
      TraceType.VIEW_CAPTURE,
      TraceType.PROTO_LOG,
      TraceType.TRANSACTIONS,
      TraceType.INPUT_EVENT_MERGED,
      TraceType.TRANSITION,
    ].includes(currentTabTraceType));
  });

  readonly currentTabHasExportToCsv = computed(() => {
    const currentTabTraceType = this.getCurrentTabTraceType();
    return (currentTabTraceType !== undefined && [
      TraceType.PROTO_LOG,
      TraceType.TRANSACTIONS,
      TraceType.INPUT_EVENT_MERGED,
      TraceType.TRANSITION,
      TraceType.CUJS,
    ].includes(currentTabTraceType));
  });

  readonly getCurrentFilterPresets = computed(() => {
    const currentTabTraceType = this.getCurrentTabTraceType();
    if (currentTabTraceType === undefined) return [];
    return this.allFilterPresets().filter(
        (preset) => preset.includes(TRACE_INFO[currentTabTraceType].name),
    );
  });

  private emitAppEvent: EmitEvent = () => Promise.resolve();
  private filterPresetsStoreKey = 'filterPresets';

  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);

  constructor() {
    const firstViewersChange = effect(() => {
      if (!this.viewInitialized()) {
        return;
      }
      const viewers = this.viewers();
      this.renderViewsTab([...viewers]);
      this.renderViewsOverlay([...viewers]);
      firstViewersChange.destroy();
    });

    const firstStoreChange = effect(() => {
      const store = this.store();
      const storedPresets = store.get(this.filterPresetsStoreKey);
      if (storedPresets) {
        this.allFilterPresets.set(JSON.parse(storedPresets) as string[]);
      }
      firstStoreChange.destroy();
    });

    afterNextRender(() => {
      this.viewInitialized.set(true);
    });

    this.filterPresetNameControl.valueChanges.subscribe(() => {
      this.changeDetectorRef.markForCheck();
    });
  }

  getTabIconColor(tab: Tab): string {
    if (tab.viewer.getViewType() === ViewType.GLOBAL_SEARCH) return '';
    const trace = tab.viewer.getTraces().at(0);
    if (!trace) {
      return '';
    }
    return TRACE_INFO[trace.type].color;
  }

  getTabIcon(tab: Tab): string {
    if (tab.viewer.getViewType() === ViewType.GLOBAL_SEARCH) {
      return TRACE_INFO[TraceType.SEARCH].icon;
    }
    const trace = tab.viewer.getTraces().at(0);
    if (!trace) {
      return '';
    }
    return TRACE_INFO[trace.type].icon;
  }

  onTabHover(event: MouseEvent, tab: Tab) {
    if (tab.isTooltipStable) {
      return;
    }
    this.ngZone.run(() => {
      (event.target as HTMLElement).dispatchEvent(new Event('mouseleave'));
      tab.isTooltipStable = true;
      this.changeDetectorRef.markForCheck();
      (event.target as HTMLElement)?.dispatchEvent(new Event('mouseenter'));
    });
  }

  async onTabClick(event: MouseEvent, tab: Tab) {
    if (event.button !== MouseEventButton.MAIN) {
      return;
    }
    await this.showTab(tab, false);
  }

  async setActiveTrace(tab: Tab) {
    const trace = tab.viewer.getTraces().at(0);
    if (trace) {
      await this.emitAppEvent(new ActiveTraceChanged(trace));
    }
  }

  async onWinscopeEvent(event: WinscopeEvent) {
    switch (event.constructor) {
      case TabbedViewSwitchRequest:
        return await this.onTabbedViewSwitchRequest(
            event as TabbedViewSwitchRequest,
        );
      case GlobalTabSwitchRequest:
        return await this.onGlobalTabSwitchRequest(
            event as GlobalTabSwitchRequest,
        );
      default:
        getLogger('TraceViewComponent')
            .trace(
                'Not processing event ' + event.constructor.name,
            );
    }
  }

  setEmitEvent(callback: EmitEvent) {
    this.emitAppEvent = callback;
  }

  isCurrentActiveTab(tab: Tab) {
    return tab === this.currentActiveTab();
  }

  getTabTooltip(viewer: AngularViewer): string {
    const desc = new Set();
    viewer.getTraces().forEach(
        (trace) => trace.getDescriptors().forEach((d) => desc.add(d)));
    return Array.from(desc).join(', ');
  }

  getTitle(viewer: AngularViewer): string {
    const traces = viewer.getTraces();
    const isDump = traces.length === 1 && traces.at(0)?.isDump();
    return viewer.getTitle() + (isDump ? ' Dump' : '');
  }

  onFilterPresetsClick() {
    this.ngZone.run(() => {
      this.isFilterPresetsPanelOpen.update((v) => !v);
      this.changeDetectorRef.markForCheck();
    });
  }

  onExportToCsvClick() {
    this.emitAppEvent(
        new ExportToCsvRequest(
            assertDefined(this.getCurrentTabTraceType()),
            ),
    );
  }

  async savePreset() {
    if (this.filterPresetNameControl.invalid) {
      return;
    }
    await this.ngZone.run(async () => {
      const value = assertDefined(this.filterPresetNameControl.value);
      const currentTabTraceType = assertDefined(this.getCurrentTabTraceType());
      const presetName = this.makeFilterPresetName(value, currentTabTraceType);

      this.allFilterPresets.update((presets) => [...presets, presetName]);
      this.store().add(
          this.filterPresetsStoreKey,
          JSON.stringify(this.allFilterPresets()),
      );

      this.filterPresetNameControl.reset();
      this.changeDetectorRef.markForCheck();
      await this.emitAppEvent(
          new FilterPresetSaveRequest(presetName, currentTabTraceType),
      );
    });
  }

  onExistingPresetClick(preset: string) {
    this.emitAppEvent(
        new FilterPresetApplyRequest(
            preset,
            assertDefined(this.getCurrentTabTraceType()),
            ),
    );
  }

  deletePreset(preset: string) {
    this.allFilterPresets.update(
        (presets) => presets.filter((p) => p !== preset),
    );
    const store = this.store();
    store.clear(preset);
    store.add(
        this.filterPresetsStoreKey,
        JSON.stringify(this.allFilterPresets()),
    );
    this.filterPresetNameControl.updateValueAndValidity();
  }

  getTraceParsingErrorWarning(tab: Tab): string {
    const trace = tab.viewer.getTraces().at(0);
    const traceType = trace?.type;

    if (traceType !== undefined) {
      const traceTypesWithParsingErrors = this.traceTypesWithParsingErrors();
      if (traceTypesWithParsingErrors.has(traceType)) {
        const errors = traceTypesWithParsingErrors.get(traceType);
        return `Trace processor errors occurred - ${errors?.join(', ')}`;
      }
    }
    return '';
  }

  private async onTabbedViewSwitchRequest(event: TabbedViewSwitchRequest) {
    const tab = this.tabs().find(
        (tab) => tab.viewer.getTraces().some(
            (trace) => trace === event.newActiveTrace),
    );
    await this.showTab(assertDefined(tab), false, event.metadata);
  }

  private async onGlobalTabSwitchRequest(event: GlobalTabSwitchRequest) {
    const tab = this.tabs().find((tab) => {
      return tab.viewer.getViewType() === ViewType.GLOBAL_SEARCH;
    });
    if (tab) {
      await this.showTab(tab, false, event.metadata);
    }
  }

  private renderViewsTab(viewers: AngularViewer[]) {
    this.tabs.set(
        viewers.filter((viewer) => viewer.getViewType() !== ViewType.OVERLAY)
            .map((viewer) => {
              return {
                viewer,
                addedToDom: false,
                isTooltipStable: false,
              };
            }),
    );

    if (this.tabs().length > 0) {
      const tabToShow = assertDefined(
          this.tabs().find(
              (tab) => tab.viewer.getViewType() !== ViewType.GLOBAL_SEARCH,
              ),
      );
      this.showTab(tabToShow, true);
    }
  }

  private renderViewsOverlay(viewers: AngularViewer[]) {
    const overlayViewers: AngularViewer[] = viewers.filter(
        (viewer) => viewer.getViewType() === ViewType.OVERLAY,
    );

    if (overlayViewers.length > 1) {
      throw new Error(
          'Only one overlay view is supported. To allow more overlay views, either create more than' +
              ' one draggable containers in this component or move the cdkDrag directives into the' +
              ' overlay view when the new Angular\'s directive composition API is available' +
              ' (https://github.com/angular/angular/issues/8785).',
      );
    }

    const overlayContainer = this.overlayContainer();
    overlayViewers.forEach((viewer) => {
      this.injectComponent(viewer, overlayContainer);
    });
  }

  private async showTab(
      tab: Tab, firstToRender: boolean,
      metadata?: TraceEntryMetadata) {
    const startTimeMs = Date.now();
    const currentActiveTab = this.currentActiveTab();
    if (tab === currentActiveTab) {
      const trace = tab.viewer.getTraces().at(0);
      if (trace) {
        await this.emitAppEvent(new ActiveTraceChanged(trace, metadata));
      }
      return;
    }

    if (currentActiveTab) {
      currentActiveTab.viewer.onHide();
    }

    const firstSwitch = !tab.addedToDom;
    if (firstSwitch) {
      this.injectComponent(tab.viewer, this.traceViewContentContainer());
      tab.addedToDom = true;
    } else {
      tab.viewer.onShow();
    }

    this.currentActiveTab.set(tab);

    if (!firstToRender) {
      await this.emitAppEvent(new TabbedViewSwitched(tab.viewer, metadata));
      Analytics.Navigation.logTabSwitched(
          tab.viewer.getTitle(),
          Date.now() - startTimeMs,
          firstSwitch,
      );
    }
    if (firstSwitch) {
      Analytics.Memory.logUsage('tab_initialized', {firstSwitch});
    }
  }

  private injectComponent(viewer: AngularViewer, container: ViewContainerRef) {
    const componentRef = container.createComponent(viewer.getComponentType());
    viewer.setComponentRef(componentRef);
    viewer.onShow();
  }

  private validateFilterPresetName(
      control: FormControl,
      filterPresets: string[],
      makeFilterPresetName: (input: string) => string,
      ): ValidationErrors|null {
    const valid = control.value &&
        !filterPresets.includes(makeFilterPresetName(control.value));
    return !valid ? {invalidInput: control.value} : null;
  }

  private makeFilterPresetName(input: string, traceType: TraceType) {
    return input + '.' + TRACE_INFO[traceType].name;
  }
}

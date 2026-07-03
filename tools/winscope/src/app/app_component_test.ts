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
import {ClipboardModule} from '@angular/cdk/clipboard';
import {CommonModule} from '@angular/common';
import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';
import {Component, input, output, signal} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatDialog} from '@angular/material/dialog';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatListModule} from '@angular/material/list';
import {MatMenuModule} from '@angular/material/menu';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatSelectModule} from '@angular/material/select';
import {MatSliderModule} from '@angular/material/slider';
import {MatSnackBar, MatSnackBarModule} from '@angular/material/snack-bar';
import {MatTabsModule} from '@angular/material/tabs';
import {MatToolbarModule} from '@angular/material/toolbar';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Title} from '@angular/platform-browser';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {Mediator} from '@app/mediator';
import {AngularViewer} from '@app/shared/angular_viewer';
import {MatDrawer, MatDrawerContainer, MatDrawerContent,} from '@app/shared/bottomnav/bottom_drawer_component';
import {WarningDialogComponent, WarningDialogResult} from '@app/shared/dialog/warning_dialog_component';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {TimelineComponent} from '@app/shared/timeline/timeline_component';
import {UserGuideComponent} from '@app/shared/user_guide/user_guide_component';
import {CollectTracesComponent} from '@app/trace_collection/collect_traces_component';
import {WdpSetupComponent} from '@app/trace_collection/wdp_setup_component';
import {WinscopeProxySetupComponent} from '@app/trace_collection/winscope_proxy_setup_component';
import {InfoBanner, InfoBannerAction, UploadTracesComponent,} from '@app/trace_loading/upload_traces_component';
import {assertDefined} from '@common/assert';
import {Store} from '@common/store/store';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {waitToBeCalled} from '@common/testing/spy_utils';
import {makeConverterZeroRteOffsets, makeRealTimestamp,} from '@common/time/testing/test_helpers';
import {Timestamp} from '@common/time/time';
import {TestFileReaderAndParserBuilder} from '@legacy_file_readers/testing/test_file_reader_and_parser_builder';
import {TestFileReaderBuilder} from '@legacy_file_readers/testing/test_file_reader_builder';
import {WinscopeEvent} from '@messaging/winscope_event';
import {EmitEvent} from '@messaging/winscope_event_emitter';
import {TraceGeometryData} from '@parsers/helpers/trace_geometry_data';
import {UserNotifier} from '@services/user_notifier';
import {FilesSource} from '@trace_api/files_source';
import {TracesBuilder} from '@trace_api/testing/traces_builder';
import {ShowTraceUploadWarning, TracePositionUpdate, TraceSearchRequest} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {AppLoadExternalTracesRequest, AppRefreshDumpsRequest, AppResetRequest,} from '@ui/shared/events/app_events';
import {BookmarksChanged, BugreportFileSelected, BugreportFileSelectionRequest,} from '@ui/shared/events/misc_events';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {GlobalTabSwitchRequest, TabbedViewSwitchRequest,} from '@ui/shared/viewers/tabbed_view_events';
import {ViewType} from '@ui/shared/viewers/viewer';
import {TimelineData} from '@ui/timeline/timeline_data';
import {LoadedFileData} from '@ui/trace_loading/loaded_file_data';
import {ParsingErrorType} from '@ui/trace_loading/parsing_error_type';
import {makeWarningFailedToInitializeTimelineData, makeWarningNoValidFiles,} from '@ui/trace_loading/warnings';
import {AppUrlParser} from '@url_parser/app_url_parser';
import {RequestData} from '@url_parser/url_request_data';
import {Observable, of} from 'rxjs';

import {AppComponent} from './app_component';
import {ExternalTpConnection, ExternalTraceConnectionState,} from './external_tp_connection';
import {RemoteTraceBootstrapper} from './remote_trace_bootstrapper';
import {ShareLinkBuilder} from './share_link_builder';
import {SnackBarOpener} from './shared/snackbar/snack_bar_opener';
import {TraceViewComponent} from './trace_view_component';
import {ViewersLoaded, ViewersUnloaded} from './viewers_events';

@Component({
  selector: 'trace-view',
  template: '',
  standalone: true,
  providers: [
    {provide: TraceViewComponent, useExisting: MockTraceViewComponent},
  ],
})
class MockTraceViewComponent {
  readonly viewers = input.required<readonly AngularViewer[]>();
  readonly store = input.required<Store>();
  readonly traceTypesWithParsingErrors = input<readonly TraceType[]>();
  setEmitEvent(_: EmitEvent) {}
  async onWinscopeEvent(_: WinscopeEvent) {}
}

@Component({
  selector: 'timeline',
  template: '',
  standalone: true,
  providers: [{provide: TimelineComponent, useExisting: MockTimelineComponent}],
})
class MockTimelineComponent {
  readonly timelineData = input.required<TimelineData>();
  readonly allTraces = input.required<Traces>();
  readonly store = input.required<Store>();
  readonly initialTabTraceType = input<TraceType>();
  readonly bookmarks = signal<Timestamp[]>([]);
  setEmitEvent(_: EmitEvent) {}
  async onWinscopeEvent(_: WinscopeEvent) {}
}

@Component({
  selector: 'collect-traces',
  template: '',
  standalone: true,
  providers: [
    {provide: CollectTracesComponent, useExisting: MockCollectTracesComponent},
  ],
})
class MockCollectTracesComponent {
  readonly store = input.required<Store>();
  readonly isTracingOrLoading = signal(false);
  readonly isChangingConnection = signal(false);
  readonly disabled = input<boolean>(false);
  readonly disabledTooltip = input<string>('');

  isLoadOperationInProgress(): boolean {
    return false;
  }

  isTracing(): boolean {
    return false;
  }

  progressMessage(): string {
    return '';
  }

  async endTrace() {}

  onOperationFinished(_: boolean) {}

  setEmitEvent(_: EmitEvent) {}
  async onWinscopeEvent(_: WinscopeEvent) {}
  setProgressObservable(_: Observable<ProgressUpdate>|undefined): void {}
}

@Component({
  selector: 'upload-traces',
  template:
      '<button class="download-btn" (click)="downloadTracesClick.emit()"></button>',
  standalone: true,
  providers: [
    {provide: UploadTracesComponent, useExisting: MockUploadTracesComponent},
  ],
})
class MockUploadTracesComponent {
  readonly storage = input.required<Store>();
  readonly loadedFileReaders = input.required<readonly FileReader[]>();
  readonly isLoadingFiles = signal(false);
  readonly viewersLoading = signal(false);
  readonly isProcessing = signal(false);
  readonly infoBanner = input<InfoBanner|undefined>();
  readonly dropBoxText =
      input<string>('Drag your Winscope file(s) or click to upload');
  readonly fileFilter = input<(files: File[]) => File[]>();
  readonly disabled = input<boolean>(false);
  readonly disabledTooltip = input<string>('');
  readonly isRemovingTracesDisabled = input<boolean>(false);
  readonly downloadTracesClick = output<void>();
  readonly removeTrace = output<FileReader>();
  readonly removeAllTraces = output<void>();
  readonly infoBannerButtonClick = output<InfoBannerAction>();
  setEmitEvent(_: EmitEvent) {}
  async onWinscopeEvent(_: WinscopeEvent) {}
  setProgressObservable(_: Observable<ProgressUpdate>|undefined): void {}
}
@Component({
  selector: 'mat-drawer',
  template: '<ng-content></ng-content>',
  providers: [{provide: MatDrawer, useExisting: MockMatDrawer}],
  standalone: true,
})
class MockMatDrawer {
  readonly mode = input<'push'|'overlay'>('overlay');
  readonly baseHeight = input(0);
}

@Component({
  selector: 'mat-drawer-container',
  template: '<ng-content></ng-content>',
  providers: [
    {provide: MatDrawerContainer, useExisting: MockMatDrawerContainer},
  ],
  standalone: true,
})
class MockMatDrawerContainer {
}

@Component({
  selector: 'mat-drawer-content',
  template: '<ng-content></ng-content>',
  standalone: true,
})
class MockMatDrawerContent {
}

@Component({
  selector: 'user-guide',
  template: '',
  standalone: true,
  providers: [
    {provide: UserGuideComponent, useExisting: MockUserGuideComponent},
  ],
})
class MockUserGuideComponent {
  readonly store = input.required<Store>();
  readonly viewers = input.required<readonly AngularViewer[]>();
  readonly closed = output<void>();
  readonly stepChanged = output<TraceType|undefined>();
}

describe('AppComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const reader = new TestFileReaderBuilder().setTimestamps([]).build();
  const converter = makeConverterZeroRteOffsets();

  let component: AppComponent;
  let downloadTracesSpy: jasmine.Spy;
  let dom: DOMTestHelper<AppComponent>;
  let matDialogOpenSpy: jasmine.Spy;
  let getTracesSpy: jasmine.Spy;
  let loadedReadersSpy: jasmine.Spy;
  let perfettoPacketSpy: jasmine.Spy;
  let parsingErrorsSpy: jasmine.Spy;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule, CommonModule,
            FormsModule,          ReactiveFormsModule,
            MatButtonModule,      MatCardModule,
            MatDividerModule,     MatFormFieldModule,
            MatIconModule,        MatInputModule,
            MatProgressBarModule, MatToolbarModule,
            MatTooltipModule,     MatMenuModule,
            MatListModule,        MatTabsModule,
            MatSelectModule,      MatSliderModule,
            MatCheckboxModule,    ClipboardModule,
            MatSnackBarModule,    WinscopeProxySetupComponent,
            WdpSetupComponent,    AppComponent,
          ],
          providers: [Title, provideHttpClient(withInterceptorsFromDi())],
        })
        .overrideComponent(AppComponent, {
          remove: {
            imports: [
              MatDrawer,
              MatDrawerContainer,
              MatDrawerContent,
              TraceViewComponent,
              TimelineComponent,
              CollectTracesComponent,
              UploadTracesComponent,
              UserGuideComponent,
            ],
          },
          add: {
            imports: [
              MockMatDrawer,
              MockMatDrawerContainer,
              MockMatDrawerContent,
              MockTraceViewComponent,
              MockTimelineComponent,
              MockCollectTracesComponent,
              MockUploadTracesComponent,
              MockUserGuideComponent,
            ],
          },
        })
        .compileComponents();

    UserNotifier.clear();
    const fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    spyOn(component.remoteTraceBootstrapper, 'onWinscopeEvent').and.resolveTo();
    TestBed.inject(ExternalTpConnection).disconnect();

    // Spy on prototype to capture all instances
    getTracesSpy = spyOn(LoadedFileData.prototype, 'getTraces')
                       .and.returnValue(
                           new Traces(),
                       );
    loadedReadersSpy = spyOn(
                           LoadedFileData.prototype,
                           'getLoadedFileReaders',
                           )
                           .and.returnValue([]);
    spyOn(
        LoadedFileData.prototype,
        'getDownloadArchiveFilename',
        )
        .and.returnValue('winscope');
    perfettoPacketSpy = spyOn(
                            LoadedFileData.prototype,
                            'getLostPerfettoPackets',
                            )
                            .and.returnValue(0);
    parsingErrorsSpy = spyOn(
                           LoadedFileData.prototype,
                           'getTraceTypesWithParsingErrors',
                           )
                           .and.returnValue(new Map());
    spyOn(TimelineData.prototype, 'getTimestampConverter')
        .and.returnValue(
            converter,
        );
    spyOn(TimelineData.prototype, 'hasTimestamps').and.returnValue(false);

    downloadTracesSpy = jasmine.createSpy('fromUrl');
    component.downloadZip = async (blob: Blob, fileName: string) => {
      downloadTracesSpy(blob, fileName);
    };
    dom = new DOMTestHelper(fixture, fixture.nativeElement);

    const dialog = assertDefined(dom.findByToken(MatDialog));
    matDialogOpenSpy = spyOn(dialog, 'open').and.callThrough();

    await dom.whenStable();
  });

  afterEach(async () => {
    await dom.whenStable();
    await dom.whenRenderingDone();
    cleanUpSnackbar();
    dom.destroy();
  });

  it('can be created', () => {
    expect(component).toBeDefined();
  });

  it('has the expected title', () => {
    expect(component.title).toBe('winscope');
  });

  it('shows permanent header items on homepage', () => {
    checkPermanentHeaderItems();
  });

  it('displays correct elements when no data loaded', async () => {
    component.dataLoaded.set(false);
    component.showDataLoadedElements.set(false);
    await dom.whenStable();
    checkHomepage();
  });

  it('displays correct elements when data loaded', async () => {
    await goToTraceView();
    checkTraceViewPage();

    spyOn(component, 'allTracesAreDumps').and.returnValue(true);
    await dom.whenStable();
    expect(dom.find('.refresh-dumps')).toBeDefined();
  });

  it('returns to homepage on upload new button click', async () => {
    await goToTraceView();
    checkTraceViewPage();
    spyOn(component.loadedFileData, 'onDestroy');
    await dom.findAndClick('.upload-new');
    checkHomepage();
  });

  it('sends event on refresh dumps button click', async () => {
    spyOn(component, 'allTracesAreDumps').and.returnValue(true);
    await goToTraceView();
    checkTraceViewPage();
    spyOn(component.loadedFileData, 'onDestroy');

    const winscopeEventSpy = spyOn(
                                 Mediator.prototype,
                                 'onWinscopeEvent',
                                 )
                                 .and.callThrough();
    await dom.findAndClick('.refresh-dumps');
    expect(winscopeEventSpy).toHaveBeenCalledTimes(2);
    checkHomepage();
    expect(winscopeEventSpy).toHaveBeenCalledWith(new AppResetRequest());
    expect(winscopeEventSpy).toHaveBeenCalledWith(new AppRefreshDumpsRequest());
  });

  it('shows download progress bar', async () => {
    await showDataLoadedElements();
    expect(
        dom.find('.download-files-section mat-progress-bar'),
        )
        .toBeUndefined();

    component.onProgressUpdate('Progress update', 10);
    await dom.whenStable();
    expect(dom.find('.download-files-section mat-progress-bar')).toBeDefined();

    component.onOperationFinished(true);
    await dom.whenStable();
    expect(
        dom.find('.download-files-section mat-progress-bar'),
        )
        .toBeUndefined();
  });

  it('downloads traces on download button click and shows download progress bar',
     async () => {
       await showDataLoadedElements();
       await clickDownloadTracesButton();
       expect(dom.find('.download-files-section mat-progress-bar'))
           .toBeDefined();
       await waitToBeCalled(downloadTracesSpy);
     });

  it('downloads traces after valid file name change', async () => {
    await showDataLoadedElements();
    await clickEditFilenameButton();
    await updateFilenameInputAndDownloadTraces('Winscope2', true);
    await waitToBeCalled(downloadTracesSpy);
    expect(downloadTracesSpy)
        .toHaveBeenCalledOnceWith(
            jasmine.any(Blob),
            'Winscope2.zip',
        );

    downloadTracesSpy.calls.reset();

    // check it works twice in a row
    await clickEditFilenameButton();
    await updateFilenameInputAndDownloadTraces('win_scope', true);
    await waitToBeCalled(downloadTracesSpy);
    expect(downloadTracesSpy)
        .toHaveBeenCalledOnceWith(
            jasmine.any(Blob),
            'win_scope.zip',
        );
  });

  it('changes page title based on archive name', async () => {
    spyOn(component.loadedFileData, 'onDestroy');
    const pageTitle = TestBed.inject(Title);
    await component.onWinscopeEvent(new ViewersUnloaded());
    expect(pageTitle.getTitle()).toBe('Winscope');

    const traces = new Traces();
    await component.timelineData.initialize(traces, undefined, converter);
    component.loadedFileData.getDownloadArchiveFilename =
        jasmine.createSpy().and.returnValue('test_archive');
    await sendOnViewersLoadedEvent();
    expect(pageTitle.getTitle()).toBe('Winscope | test_archive');
  });

  it('handles ViewersUnloaded event', async () => {
    const loadedFileData = component.loadedFileData;
    const timelineData = component.timelineData;
    const mediator = component.mediator;
    const spy = spyOn(component.loadedFileData, 'onDestroy');

    await component.onWinscopeEvent(new ViewersUnloaded());
    expect(spy).toHaveBeenCalledTimes(1);
    expect(component.loadedFileData).not.toBe(loadedFileData);
    expect(component.timelineData).not.toBe(timelineData);
    expect(component.mediator).not.toBe(mediator);
  });

  it('handles removeTrace from upload traces component - files still remaining',
     async () => {
       const loadedFileData = component.loadedFileData;
       loadedReadersSpy.and.returnValue([reader]);
       const removeReaderSpy = spyOn(loadedFileData, 'removeFileReader');
       const onDestroySpy = spyOn(loadedFileData, 'onDestroy');
       const mediatorSpy = spyOn(
                               component.mediator,
                               'setLoadedFileData',
                               )
                               .and.callThrough();

       component.uploadTracesComponent()?.removeTrace.emit(reader);
       await dom.whenStable();

       expect(removeReaderSpy).toHaveBeenCalledOnceWith(reader);
       expect(onDestroySpy).not.toHaveBeenCalled();
       expect(component.loadedFileData).toBe(loadedFileData);
       expect(mediatorSpy).not.toHaveBeenCalled();
     });

  it('handles removeTrace from upload traces component - all files removed',
     async () => {
       loadedReadersSpy.and.returnValue([]);
       const loadedFileData = component.loadedFileData;
       const removeReaderSpy = spyOn(loadedFileData, 'removeFileReader');
       const onDestroySpy = spyOn(loadedFileData, 'onDestroy');
       const mediatorSpy = spyOn(
                               component.mediator,
                               'setLoadedFileData',
                               )
                               .and.callThrough();

       component.uploadTracesComponent()?.removeTrace.emit(reader);
       await dom.whenStable();

       expect(removeReaderSpy).toHaveBeenCalledOnceWith(reader);
       expect(onDestroySpy).toHaveBeenCalledTimes(1);
       expect(component.loadedFileData).not.toBe(loadedFileData);
       expect(mediatorSpy).toHaveBeenCalledOnceWith(component.loadedFileData);
     });

  it('handles removeAllTraces from upload traces component', async () => {
    const loadedFileData = component.loadedFileData;
    const spyLoadedFileData = spyOn(loadedFileData, 'onDestroy');
    const spyMediator = spyOn(
                            component.mediator,
                            'setLoadedFileData',
                            )
                            .and.callThrough();

    component.uploadTracesComponent()?.removeAllTraces.emit();
    await dom.whenStable();
    expect(spyLoadedFileData).toHaveBeenCalledTimes(1);
    expect(component.loadedFileData).not.toBe(loadedFileData);
    expect(spyMediator).toHaveBeenCalledOnceWith(component.loadedFileData);
  });

  it('does not download traces if invalid file name chosen', async () => {
    await showDataLoadedElements();
    await clickEditFilenameButton();
    await updateFilenameInputAndDownloadTraces('w?n$cope', false);
    expect(downloadTracesSpy).not.toHaveBeenCalled();
  });

  it('behaves as expected when entering valid then invalid then valid file names',
     async () => {
       await showDataLoadedElements();
       await clickEditFilenameButton();
       await updateFilenameInputAndDownloadTraces('Winscope2', true);
       await waitToBeCalled(downloadTracesSpy);
       expect(downloadTracesSpy)
           .toHaveBeenCalledOnceWith(
               jasmine.any(Blob),
               'Winscope2.zip',
           );
       downloadTracesSpy.calls.reset();

       await clickEditFilenameButton();
       await updateFilenameInputAndDownloadTraces('w?n$cope', false);
       expect(downloadTracesSpy).not.toHaveBeenCalled();

       await updateFilenameInputAndDownloadTraces('win.scope', true);
       await waitToBeCalled(downloadTracesSpy);
       expect(downloadTracesSpy)
           .toHaveBeenCalledOnceWith(
               jasmine.any(Blob),
               'win.scope.zip',
           );
     });

  it('validates filename on enter key, escape key or focus out', async () => {
    const spy = spyOn(component, 'trySubmitFilename');
    await showDataLoadedElements();
    await clickEditFilenameButton();
    const inputField = dom.get('.file-name-input-field');
    inputField.get('input').updateValue('valid_file_name');

    await inputField.keydownEnter();
    expect(spy).toHaveBeenCalledTimes(1);

    await inputField.keydownEsc();
    expect(spy).toHaveBeenCalledTimes(2);

    await inputField.focusOut();
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('downloads traces from upload traces section', async () => {
    loadedReadersSpy.and.returnValue([reader]);
    await dom.whenStable();
    const downloadButtonClickSpy = spyOn(
        component,
        'onDownloadTracesButtonClick',
    );
    await dom.findAndClick('upload-traces .download-btn');
    expect(downloadButtonClickSpy)
        .toHaveBeenCalledOnceWith(
            component.uploadTracesComponent(),
        );
  });

  it('shows cross tool sync button', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    expect(fileDescriptor.find('.cross-tool-sync-button')).toBeUndefined();

    spyOn(
        component.crossToolProtocol,
        'isAllowedTimestampSync',
        )
        .and.returnValue(true);
    await dom.markForCheckAndWaitStable();
    const syncButton = fileDescriptor.get('.cross-tool-sync-button');
    await syncButton.checkTooltip('Cross Tool Sync OFF (Click to turn ON)');
    syncButton.checkClassName('mat-accent', true);
    syncButton.checkClassName('mat-primary', false);

    await syncButton.click();
    await syncButton.checkTooltip('Cross Tool Sync ON (Click to turn OFF)');
    syncButton.checkClassName('mat-primary', true);
    syncButton.checkClassName('mat-accent', false);

    await syncButton.click();
    await syncButton.checkTooltip('Cross Tool Sync OFF (Click to turn ON)');
    syncButton.checkClassName('mat-accent', true);
    syncButton.checkClassName('mat-primary', false);
  });

  it('shows warning icon for packet loss', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    fileDescriptor.checkClassName('file-warning', false);
    expect(fileDescriptor.find('.warning-icon')).toBeUndefined();

    perfettoPacketSpy.and.returnValue(1);
    await dom.markForCheckAndWaitStable();
    fileDescriptor.checkClassName('file-warning', true);
    const warningIcon = fileDescriptor.get('.warning-icon');
    await warningIcon.checkTooltip(
        '1 Perfetto packet lost during tracing - data may be incomplete',
    );

    perfettoPacketSpy.and.returnValue(4);
    await dom.markForCheckAndWaitStable();
    await warningIcon.checkTooltip(
        '4 Perfetto packets lost during tracing - data may be incomplete',
    );
  });

  it('shows warning icon for trace processor single error', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    fileDescriptor.checkClassName('file-warning', false);
    expect(fileDescriptor.find('.warning-icon')).toBeUndefined();

    parsingErrorsSpy.and.returnValue(
        new Map([[TraceType.PROTO_LOG, [ParsingErrorType.DATA_INCOMPLETE]]]),
    );
    await dom.markForCheckAndWaitStable();
    fileDescriptor.checkClassName('file-warning', true);
    const warningIcon = fileDescriptor.get('.warning-icon');
    await warningIcon.checkTooltip(
        'Trace processor errors occurred - data may be incomplete',
    );

    parsingErrorsSpy.and.returnValue(
        new Map([
          [
            TraceType.INPUT_METHOD_CLIENTS,
            [ParsingErrorType.DECODING_HASH_COLLISION],
          ],
        ]),
    );
    await dom.markForCheckAndWaitStable();
    await warningIcon.checkTooltip(
        'Trace processor errors occurred - decoding hash collision',
    );
  });

  it('shows warning icon for trace processor multiple errors', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    fileDescriptor.checkClassName('file-warning', false);
    expect(fileDescriptor.find('.warning-icon')).toBeUndefined();

    parsingErrorsSpy.and.returnValue(
        new Map([
          [
            TraceType.INPUT_METHOD_CLIENTS,
            [
              ParsingErrorType.DECODING_HASH_COLLISION,
              ParsingErrorType.DATA_INCOMPLETE,
            ],
          ],
        ]),
    );
    await dom.markForCheckAndWaitStable();
    const warningIcon = fileDescriptor.get('.warning-icon');
    await warningIcon.checkTooltip(
        'Trace processor errors occurred - decoding hash collision, data may be incomplete',
    );
  });

  it('shows combined warning message for decoding hash collision', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    fileDescriptor.checkClassName('file-warning', false);
    expect(fileDescriptor.find('.warning-icon')).toBeUndefined();

    parsingErrorsSpy.and.returnValue(
        new Map([
          [TraceType.PROTO_LOG, ParsingErrorType.DECODING_HASH_COLLISION],
        ]),
    );
    perfettoPacketSpy.and.returnValue(1);
    await dom.markForCheckAndWaitStable();

    fileDescriptor.checkClassName('file-warning', true);
    const warningIcon = fileDescriptor.get('.warning-icon');
    await warningIcon.checkTooltip(
        '1 Perfetto packet lost during tracing and trace processor errors occurred - decoding hash collision',
    );
  });

  it('shows combined warning message for incomplete data', async () => {
    await showDataLoadedElements();
    const fileDescriptor = dom.get('.file-descriptor');
    fileDescriptor.checkClassName('file-warning', false);
    expect(fileDescriptor.find('.warning-icon')).toBeUndefined();

    parsingErrorsSpy.and.returnValue(
        new Map([[TraceType.PROTO_LOG, ParsingErrorType.DATA_INCOMPLETE]]),
    );
    perfettoPacketSpy.and.returnValue(1);
    await dom.markForCheckAndWaitStable();

    fileDescriptor.checkClassName('file-warning', true);
    const warningIcon = fileDescriptor.get('.warning-icon');
    await warningIcon.checkTooltip(
        '1 Perfetto packet lost during tracing and trace processor errors occurred - data may be incomplete',
    );
  });

  it('opens shortcuts panel via dialog', () => {
    component.openShortcutsPanel();
    expect(matDialogOpenSpy).toHaveBeenCalled();
  });

  it('opens popup blocked dialog and returns result on close', async () => {
    const dialogRefSpy = jasmine.createSpyObj('MatDialogRef', ['beforeClosed']);
    matDialogOpenSpy.and.returnValue(dialogRefSpy);
    const dialogResult: WarningDialogResult = {
      closeActionText: 'Retry',
      selectedOptions: [],
    };
    dialogRefSpy.beforeClosed.and.returnValue(of(dialogResult));

    const resultPromise = component.showPopupBlockedDialog();
    expect(matDialogOpenSpy).toHaveBeenCalledWith(WarningDialogComponent, {
      width: '400px',
      disableClose: true,
      panelClass: 'warning-panel',
      data: {
        title: 'Popup Blocked',
        message:
            'Login required to fetch traces from URL. Please allow popups for this site in your browser settings and try again.',
        actions: ['Cancel'],
        closeText: 'Retry',
      },
    });
    expect(await resultPromise).toBe(true);

    matDialogOpenSpy.and.callThrough();
  });

  it('sets snackbar opener to global user notifier', async () => {
    expect(dom.findInDocument('snack-bar')).toBeUndefined();
    UserNotifier.add(makeWarningNoValidFiles());
    UserNotifier.notify();
    await dom.whenStable();
    expect(dom.findInDocument('snack-bar')).toBeDefined();

    const snackbar = dom.getSnackBar();
    await snackbar.findAndClick('.snack-bar-actions .close-button');
    expect(dom.findInDocument('snack-bar')).toBeUndefined();
  });

  it('does not open new snackbar until existing snackbar has been dismissed',
     async () => {
       expect(dom.findInDocument('snack-bar')).toBeUndefined();
       const firstMessage = makeWarningNoValidFiles();
       UserNotifier.add(firstMessage);
       UserNotifier.notify();
       await dom.whenRenderingDone();
       let snackbar = dom.getSnackBar();
       snackbar.checkText(firstMessage.message);

       const secondMessage = makeWarningFailedToInitializeTimelineData();
       UserNotifier.add(secondMessage);
       UserNotifier.notify();
       await dom.whenStable();
       await dom.whenRenderingDone();
       snackbar = dom.getSnackBar();
       snackbar.checkText(firstMessage.message);

       await snackbar.findAndClick('.snack-bar-actions .close-button');

       // Wait for the second snackbar to appear
       // We cannot use dom.whenStable() because it waits for the snackbar
       // duration timer (5s)
       for (let i = 0; i < 50; i++) {
         await new Promise((resolve) => setTimeout(resolve, 50));
         await dom.whenStable();
         if (document.querySelector('snack-bar')
                 ?.textContent?.includes(secondMessage.message)) {
           break;
         }
       }

       // The previous snackbar might still be animating out, or the new one
       // animating in.
       snackbar = dom.getSnackBar();
       snackbar.checkText(secondMessage.message);
     });

  it('shows bugreport selection dialog', async () => {
    expect(dom.findInDocument('warning-dialog')).toBeUndefined();
    let eventHandled = false;
    void component
        .onWinscopeEvent(new BugreportFileSelectionRequest(['f1', 'f2']))
        .then(() => {
          eventHandled = true;
        });
    await dom.whenStable();
    const dialog = dom.getInDocument('warning-dialog');
    expect(eventHandled).toBeFalse();

    dialog.get('.warning-message')
        .checkTextExact(
            'Multiple Perfetto traces found. Select one to process:');

    const [option1, option2] = dialog.findAll(
        '.warning-action-boxes mat-checkbox',
    );
    option1.checkTextExact('f1');
    option2.checkTextExact('f2');
    await option2.dispatchEvent(new Event('change'));
    expect(eventHandled).toBeFalse();

    const mediatorSpy = spyOn(component.mediator, 'onWinscopeEvent');
    const actions = dialog.findAll('.warning-action-buttons button');
    expect(actions.length).toBe(1);
    await actions[0].click();
    expect(eventHandled).toBeTrue();
    expect(mediatorSpy)
        .toHaveBeenCalledOnceWith(
            new BugreportFileSelected('f2'),
        );
    expect(dom.findInDocument('warning-dialog')).toBeUndefined();
  });

  describe('settings button', () => {
    let isInsideWinscopeProxyFrameSpy: jasmine.Spy;
    let getReportedParentOriginSpy: jasmine.Spy;

    beforeEach(() => {
      isInsideWinscopeProxyFrameSpy = spyOn(
                                          component,
                                          'isInsideWinscopeProxyFrame',
                                          )
                                          .and.returnValue(false);
      getReportedParentOriginSpy = spyOn(
                                       component,
                                       'getReportedParentOrigin',
                                       )
                                       .and.returnValue(undefined);
    });

    it('is not shown if not in winscope proxy iframe', async () => {
      await dom.whenStable();
      expect(dom.find('.iframe-settings')).toBeUndefined();
    });

    it('is shown if in winscope proxy iframe', async () => {
      isInsideWinscopeProxyFrameSpy.and.returnValue(true);
      await dom.markForCheckAndWaitStable();
      expect(dom.find('.iframe-settings')).toBeDefined();
    });

    it('sends message to parent on click', async () => {
      const parentOrigin = 'https://allowed.origin';
      isInsideWinscopeProxyFrameSpy.and.returnValue(true);
      getReportedParentOriginSpy.and.returnValue(parentOrigin);
      await dom.markForCheckAndWaitStable();
      const postMessageSpy: jasmine.Spy<
          (
              message: string,
              targetOrigin: string,
              transfer?: Transferable[],
              ) => void> = spyOn(window.parent, 'postMessage');
      await dom.findAndClick('.iframe-settings');
      expect(postMessageSpy)
          .toHaveBeenCalledOnceWith(
              JSON.stringify({action: 'openSettings'}),
              parentOrigin,
          );
    });
  });

  describe('share button', async () => {
    let canShareLinkSpy: jasmine.Spy;
    let getReportedParentOriginSpy: jasmine.Spy;
    let getEncodedRequestDataSpy: jasmine.Spy;

    beforeEach(() => {
      canShareLinkSpy = spyOn(
                            ShareLinkBuilder.prototype,
                            'canShareLink',
                            )
                            .and.returnValue(false);
      getReportedParentOriginSpy = spyOn(
                                       component,
                                       'getReportedParentOrigin',
                                       )
                                       .and.returnValue(undefined);
      getEncodedRequestDataSpy =
          spyOn(component, 'getEncodedRequestData').and.resolveTo(undefined);
      dom.markForCheck();
    });

    it('is always shown', async () => {
      await dom.markForCheckAndWaitStable();
      expect(dom.find('.share-btn')).toBeDefined();
    });

    describe('when not in winscope proxy iframe', () => {
      beforeEach(async () => {
        canShareLinkSpy.and.returnValue(false);
        await dom.markForCheckAndWaitStable();
      });

      it('is disabled', () => {
        const shareButton = dom.get('.share-btn');
        shareButton.checkDisabled(true);
      });

      it('shows tooltip explaining why it is disabled', async () => {
        const shareButtonWrapper = dom.get('.share-btn-wrapper');
        await shareButtonWrapper.checkTooltip(
            'Share functionality is not available for the provided traces',
        );
      });
    });

    describe('when in winscope proxy iframe', () => {
      const parentOrigin = 'https://winscope.android.com';
      const request: RequestData = {
        artifacts: [{name: 'artifact', invocationId: '123'}],
        openedWithArtifacts: true,
      };

      beforeEach(async () => {
        canShareLinkSpy.and.callThrough();
        spyOn(component, 'isInsideWinscopeProxyFrame').and.returnValue(true);
        getReportedParentOriginSpy.and.returnValue(parentOrigin);
        getEncodedRequestDataSpy.and.resolveTo(request);
        component.updateShareState();
        await dom.markForCheckAndWaitStable();
      });

      it('is enabled', () => {
        const shareButton = dom.get('.share-btn');
        shareButton.checkDisabled(false);
      });

      it('is disabled when openedWithArtifacts false and no artifacts to share',
         async () => {
           getEncodedRequestDataSpy.and.resolveTo({
             artifacts: [],
             openedWithArtifacts: false,
           });
           component.updateShareState();
           await dom.markForCheckAndWaitStable();
           dom.get('.share-btn').checkDisabled(true);
         });

      it('shows "Share" tooltip', async () => {
        const shareButton = dom.get('.share-btn');
        await shareButton.checkTooltip('Share');
      });

      it('generates correct share link and shows it in menu', async () => {
        component.updateShareLink();
        await dom.whenStable();

        const params = new URLSearchParams();
        params.set(
            'request',
            btoa(
                JSON.stringify({
                  artifacts: request.artifacts,
                  openedWithArtifacts: true,
                }),
                ),
        );
        const expectedLink = `${parentOrigin}?${params.toString()}`;
        expect(component.generatedShareLink()).toEqual(expectedLink);

        await dom.findAndClick('.share-btn');

        const shareInputElement = dom.getInDocument('.share-link-field input');
        shareInputElement.checkValue(expectedLink);

        const copyButton = dom.getInDocument('.share-link-container button');
        copyButton.checkDisabled(false);
      });

      it('generates correct share link with no artifacts', async () => {
        const request: RequestData = {
          artifacts: [],
          openedWithArtifacts: true,
        };
        getEncodedRequestDataSpy.and.resolveTo(request);

        component.updateShareState();
        await dom.whenStable();

        const params = new URLSearchParams();
        params.set(
            'request',
            btoa(JSON.stringify({artifacts: [], openedWithArtifacts: true})),
        );
        const expectedLink = `${parentOrigin}?${params.toString()}`;
        expect(component.generatedShareLink()).toEqual(expectedLink);

        await dom.findAndClick('.share-btn');

        const shareInputElement = dom.getInDocument('.share-link-field input');
        shareInputElement.checkValue(expectedLink);
      });

      it('generates correct share link with issue tracker params and empty request',
         async () => {
           getEncodedRequestDataSpy.and.resolveTo(undefined);
           spyOn(AppUrlParser.prototype, 'getIssueId')
               .and.returnValue('123456');
           spyOn(AppUrlParser.prototype, 'getAttachmentIds').and.returnValue([
             '789', '101'
           ]);
           spyOn(AppUrlParser.prototype, 'getSourceType')
               .and.returnValue('buganizer');

           component.updateShareState();
           await dom.whenStable();

           const expectedLink = `${
               parentOrigin}?issue=123456&attachments=789%2C101&sourceType=buganizer`;
           expect(component.generatedShareLink()).toEqual(expectedLink);

           await dom.findAndClick('.share-btn');

           const shareInputElement =
               dom.getInDocument('.share-link-field input');
           shareInputElement.checkValue(expectedLink);
         });

      it('disables copy button when no link is generated', async () => {
        await dom.findAndClick('.share-btn');

        component.generatedShareLink.set('');
        await dom.whenStable();

        const copyButton = dom.getInDocument('.share-link-container button');
        copyButton.checkDisabled(true);
      });
    });
  });

  describe('processRequestData', () => {
    let getEncodedRequestDataSpy: jasmine.Spy;
    let onWinscopeEventSpy: jasmine.Spy;

    beforeEach(async () => {
      await buildTraces();
      component.dataLoaded.set(true);
      component.showDataLoadedElements.set(true);
      getEncodedRequestDataSpy =
          spyOn(component, 'getEncodedRequestData').and.resolveTo(undefined);
      onWinscopeEventSpy = spyOn(
                               component.mediator,
                               'onWinscopeEvent',
                               )
                               .and.callThrough();
    });

    it('processes bookmarks', async () => {
      await component.timelineData.initialize(
          new Traces(),
          undefined,
          converter,
      );
      await dom.whenStable();
      const request: RequestData = {
        artifacts: [],
        bookmarks: ['10', '20'],
      };
      getEncodedRequestDataSpy.and.resolveTo(request);
      await sendOnViewersLoadedEvent();

      const bookmarksChangedEvent =
          onWinscopeEventSpy.calls.all()
              .find((call) => call.args[0] instanceof BookmarksChanged)
              ?.args[0] as BookmarksChanged;
      expect(bookmarksChangedEvent).toBeInstanceOf(BookmarksChanged);
      expect(bookmarksChangedEvent.bookmarks.length).toEqual(2);
      expect(bookmarksChangedEvent.bookmarks[0].getValueNs())
          .toEqual(
              BigInt(10),
          );
      expect(bookmarksChangedEvent.bookmarks[1].getValueNs())
          .toEqual(
              BigInt(20),
          );
      expect(component.timelineComponent()?.bookmarks().length).toEqual(2);
    });

    it('processes timestamp', async () => {
      const traces = new TracesBuilder()
                         .setTimestamps(
                             TraceType.SURFACE_FLINGER,
                             [
                               converter.makeTimestampFromNs(BigInt(10)),
                             ])
                         .build();
      await component.timelineData.initialize(traces, undefined, converter);
      await dom.whenStable();
      component.timelineData.trySetActiveTrace(
          assertDefined(traces.getTrace(TraceType.SURFACE_FLINGER)),
      );

      const request: RequestData = {
        artifacts: [],
        timestamp: '15',
      };
      getEncodedRequestDataSpy.and.resolveTo(request);

      await sendOnViewersLoadedEvent();

      const tracePositionUpdateEvent =
          onWinscopeEventSpy.calls.all()
              .find((call) => call.args[0] instanceof TracePositionUpdate)
              ?.args[0] as TracePositionUpdate;
      expect(tracePositionUpdateEvent).toBeInstanceOf(TracePositionUpdate);
      expect(tracePositionUpdateEvent.position.timestamp.getValueNs())
          .toEqual(
              BigInt(15),
          );
      expect(tracePositionUpdateEvent.updateTimeline).toBeTrue();
    });

    it('processes search queries', async () => {
      spyOn(component.loadedFileData, 'tryCreateSearchTrace')
          .and.resolveTo(
              undefined,
          );
      spyOn(UserNotifier, 'add');
      await component.timelineData.initialize(
          new Traces(),
          undefined,
          converter,
      );
      await dom.whenStable();
      const request: RequestData = {
        artifacts: [],
        searchQueries: ['query1', 'query2'],
      };
      getEncodedRequestDataSpy.and.resolveTo(request);

      await sendOnViewersLoadedEvent();

      const searchRequests = onWinscopeEventSpy.calls.all().filter(
          (call) => call.args[0] instanceof TraceSearchRequest);
      expect(searchRequests.length).toEqual(2);
      expect(searchRequests[0].args[0].query).toEqual('query1');
      expect(searchRequests[1].args[0].query).toEqual('query2');
      expect(
          component.loadedFileData.tryCreateSearchTrace,
          )
          .toHaveBeenCalledTimes(2);
      expect(
          component.loadedFileData.tryCreateSearchTrace,
          )
          .toHaveBeenCalledWith('query1');
      expect(
          component.loadedFileData.tryCreateSearchTrace,
          )
          .toHaveBeenCalledWith('query2');
    });

    it('processes trace type to switch view', async () => {
      const traces =
          new TracesBuilder().setEntries(TraceType.SURFACE_FLINGER, []).build();
      const trace = assertDefined(traces.getTrace(TraceType.SURFACE_FLINGER));
      getTracesSpy.and.returnValue(traces);

      await component.timelineData.initialize(traces, undefined, converter);
      await dom.whenStable();
      const request: RequestData = {
        artifacts: [],
        traceType: TraceType.SURFACE_FLINGER,
      };
      getEncodedRequestDataSpy.and.resolveTo(request);

      const mockViewer: AngularViewer = {
        getTraces: () => [trace],
        onWinscopeEvent: jasmine.createSpy(),
        setEmitEvent: jasmine.createSpy(),
        getTitle: () => 'Mock View',
        onDestroy: () => {},
        getViewType: () => ViewType.TRACE_TAB,
        setComponentRef: jasmine.createSpy(),
        onShow: () => {},
        onHide: () => {},
        getComponentType: jasmine.createSpy(),
      };

      await sendOnViewersLoadedEvent([mockViewer]);

      const switchRequest =
          onWinscopeEventSpy.calls.all()
              .find((call) => call.args[0] instanceof TabbedViewSwitchRequest)
              ?.args[0] as TabbedViewSwitchRequest;
      expect(switchRequest).toBeInstanceOf(TabbedViewSwitchRequest);
    });
  });

  describe('user guide', () => {
    beforeEach(() => {
      component.persistentStore.clear(UserGuideComponent.STORE_KEY_REPEAT_USER);
    });

    afterEach(() => {
      component.persistentStore.clear(UserGuideComponent.STORE_KEY_REPEAT_USER);
    });

    it('does not show user guide initially if repeat user is true in persistent store, shows on click',
       async () => {
         component.persistentStore.add(
             UserGuideComponent.STORE_KEY_REPEAT_USER,
             'true',
         );
         await sendOnViewersLoadedEvent();
         await dom.whenStable();
         expect(dom.find('user-guide')).toBeUndefined();

         await dom.findAndClick('.user-guide-btn');
         expect(dom.find('user-guide')).toBeDefined();
       });

    it('automatically shows user guide on trace load if repeat user is not true in persistent store',
       async () => {
         await sendOnViewersLoadedEvent();
         await dom.whenStable();
         expect(dom.find('user-guide')).toBeDefined();

         const userGuide = assertDefined(
             dom.findByDirective(MockUserGuideComponent),
         );
         userGuide.closed.emit();
         await dom.whenStable();
         expect(dom.find('user-guide')).toBeUndefined();

         await dom.findAndClick('.user-guide-btn');
         expect(dom.find('user-guide')).toBeDefined();
       });

    it('handles user guide step change', async () => {
      const winscopeEventSpy = spyOn(
                                   component.mediator,
                                   'onWinscopeEvent',
                                   )
                                   .and.callThrough();

      const traces = new TracesBuilder()
                         .setTimestamps(
                             TraceType.SURFACE_FLINGER,
                             [
                               converter.makeTimestampFromNs(BigInt(10)),
                             ])
                         .build();
      getTracesSpy.and.returnValue(traces);

      await component.timelineData.initialize(traces, undefined, converter);
      await sendOnViewersLoadedEvent();
      await dom.whenStable();

      winscopeEventSpy.calls.reset();
      const userGuide = assertDefined(
          dom.findByDirective(MockUserGuideComponent),
      );
      userGuide.stepChanged.emit(TraceType.SURFACE_FLINGER);
      await dom.whenStable();

      const switchRequestCall = winscopeEventSpy.calls.all().find(
          (c) => c.args[0] instanceof TabbedViewSwitchRequest);
      expect(switchRequestCall).toBeDefined();
      expect(
          (switchRequestCall?.args[0] as TabbedViewSwitchRequest)
              .newActiveTrace.type,
          )
          .toEqual(TraceType.SURFACE_FLINGER);

      const positionUpdateCall = winscopeEventSpy.calls.all().find(
          (c) => c.args[0] instanceof TracePositionUpdate);
      expect(positionUpdateCall).toBeDefined();
      expect(
          (positionUpdateCall?.args[0] as TracePositionUpdate)
              .position.timestamp.getValueNs(),
          )
          .toEqual(BigInt(10));

      winscopeEventSpy.calls.reset();
      userGuide.stepChanged.emit(TraceType.SEARCH);
      await dom.whenStable();

      const searchTabRequestCall = winscopeEventSpy.calls.all().find(
          (c) => c.args[0] instanceof GlobalTabSwitchRequest);
      expect(searchTabRequestCall).toBeDefined();
    });
  });

  describe('external trace processor', () => {
    const serverUrl = 'ws://127.0.0.1:9001/websocket';
    let connection: ExternalTpConnection;

    beforeEach(() => {
      connection = TestBed.inject(ExternalTpConnection);
    });

    it('shows correct status pill for connected trace processor', async () => {
      await setupTraceViewWithExternalTp();
      await setConnectionState(ExternalTraceConnectionState.CONNECTED);

      const statusPill = dom.get('.external-processor-status');
      statusPill.checkClassName('connected');
      statusPill.checkText('Connected to external trace processor');
      expect(dom.find('.disconnect-external-processor')).toBeDefined();
      dom.get('mat-drawer-container')
          .checkClassName('disabled-component', false);
    });

    it('shows correct status pill for error in connection status', async () => {
      const onWinscopeEventSpy = await setupTraceViewWithExternalTp();
      await setConnectionState(ExternalTraceConnectionState.ERROR);
      expect(onWinscopeEventSpy)
          .not.toHaveBeenCalledWith(
              jasmine.any(AppResetRequest),
          );

      const statusPill = dom.get('.external-processor-status');
      statusPill.checkClassName('error');
      statusPill.checkText('Connection lost');
      expect(dom.find('.retry-external-processor-mini')).toBeDefined();
      expect(dom.find('.disconnect-external-processor')).toBeDefined();
      dom.get('mat-drawer-container')
          .checkClassName('disabled-component', true);
    });

    it('displays reconnecting status and disconnect button in toolbar',
       async () => {
         await setupTraceViewWithExternalTp();
         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);

         const statusPill = dom.get('.external-processor-status');
         statusPill.checkClassName('reconnecting');
         statusPill.checkText('Reconnecting to external trace processor...');
         expect(dom.find('.spinner-container.mini')).toBeDefined();
         expect(dom.find('.disconnect-external-processor')).toBeDefined();
         dom.get('mat-drawer-container').checkClassName('disabled-component');
       });

    it('handles retry from toolbar', async () => {
      await setupTraceViewWithExternalTp();
      await setConnectionState(ExternalTraceConnectionState.ERROR);
      await dom.findAndClick('.retry-external-processor-mini');
      expect(connection.connect).toHaveBeenCalledWith(serverUrl);

      await setConnectionState(ExternalTraceConnectionState.CONNECTING);
      const statusPill = dom.get('.external-processor-status');
      statusPill.checkClassName('connecting');
      statusPill.checkText('Connecting to external trace processor...');
      expect(dom.find('.spinner-container.mini')).toBeDefined();
      dom.get('mat-drawer-container')
          .checkClassName('disabled-component', false);
    });

    it('handles disconnect from toolbar', async () => {
      const onWinscopeEventSpy = await setupTraceViewWithExternalTp();
      await setConnectionState(ExternalTraceConnectionState.ERROR);
      await dom.findAndClick('.disconnect-external-processor');
      expect(connection.disconnect).toHaveBeenCalled();
      expect(onWinscopeEventSpy)
          .toHaveBeenCalledWith(
              jasmine.any(AppResetRequest),
          );
    });

    it('disconnects from external trace processor when toolbar disconnect button is clicked during reconnection',
       async () => {
         const onWinscopeEventSpy = await setupTraceViewWithExternalTp();
         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         await dom.findAndClick('.disconnect-external-processor');
         expect(connection.disconnect).toHaveBeenCalled();
         expect(onWinscopeEventSpy)
             .toHaveBeenCalledWith(
                 jasmine.any(AppResetRequest),
             );
       });

    it('computes isExternalTraceProcessorConnected correctly based on connection state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         await setConnectionState(ExternalTraceConnectionState.DISCONNECTED);
         expect(component.isExternalTraceProcessorConnected()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         expect(component.isExternalTraceProcessorConnected()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         expect(component.isExternalTraceProcessorConnected()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.isExternalTraceProcessorConnected()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.isExternalTraceProcessorConnected()).toBeTrue();
       });

    it('computes isRemovingTracesDisabled correctly based on connection state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         await setConnectionState(ExternalTraceConnectionState.DISCONNECTED);
         expect(component.isRemovingTracesDisabled()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         expect(component.isRemovingTracesDisabled()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         expect(component.isRemovingTracesDisabled()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.isRemovingTracesDisabled()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.isRemovingTracesDisabled()).toBeTrue();
       });

    it('computes isTraceCollectionDisabled correctly based on connection state and data loaded state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         await setConnectionState(ExternalTraceConnectionState.DISCONNECTED);
         expect(component.isTraceCollectionDisabled()).toBeFalse();

         component.dataLoaded.set(true);
         await dom.whenStable();
         expect(component.isTraceCollectionDisabled()).toBeTrue();

         component.dataLoaded.set(false);
         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         expect(component.isTraceCollectionDisabled()).toBeTrue();

         component.dataLoaded.set(true);
         await dom.whenStable();
         expect(component.isTraceCollectionDisabled()).toBeTrue();
       });

    it('computes traceCollectionDisabledTooltip correctly based on connection state and data loaded state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         await setConnectionState(ExternalTraceConnectionState.DISCONNECTED);
         expect(component.traceCollectionDisabledTooltip()).toBe('');

         component.dataLoaded.set(true);
         await dom.whenStable();
         expect(component.traceCollectionDisabledTooltip())
             .toBe('Trace collection is disabled while viewing traces.');

         component.dataLoaded.set(false);
         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         const externalTpMsg =
             'Trace collection is disabled while connected to an external trace processor.';
         expect(component.traceCollectionDisabledTooltip()).toBe(externalTpMsg);

         component.dataLoaded.set(true);
         await dom.whenStable();
         expect(component.traceCollectionDisabledTooltip()).toBe(externalTpMsg);
       });

    it('computes isOverlayLoading correctly based on connection state and data loaded state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         await setConnectionState(ExternalTraceConnectionState.DISCONNECTED);
         expect(component.isOverlayLoading()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         expect(component.isOverlayLoading()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         expect(component.isOverlayLoading()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.isOverlayLoading()).toBeFalse();

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.isOverlayLoading()).toBeFalse();

         component.dataLoaded.set(true);
         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.isOverlayLoading()).toBeTrue();

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.isOverlayLoading()).toBeTrue();
       });

    it('computes overlayLoadingMessage correctly based on connection state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         expect(component.overlayLoadingMessage())
             .toBe('Connecting to external trace processor...');

         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.overlayLoadingMessage())
             .toBe('Lost connection - retrying...');

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.overlayLoadingMessage())
             .toBe('Lost connection to external trace processor.');
       });

    it('computes overlayCancelButtonLabel correctly based on connection state',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         expect(component.overlayCancelButtonLabel()).toBe('Cancel');

         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);
         expect(component.overlayCancelButtonLabel())
             .toBe('Return to homepage');

         await setConnectionState(ExternalTraceConnectionState.ERROR);
         expect(component.overlayCancelButtonLabel())
             .toBe('Return to homepage');
       });

    it('cancels overlay loading, disconnects, and returns to homepage on cancel button click',
       async () => {
         const onWinscopeEventSpy =
             spyOn(component.mediator, 'onWinscopeEvent');
         spyOn(connection, 'disconnect');

         await setConnectionState(ExternalTraceConnectionState.CONNECTING);
         await dom.findAndClick('.landing-overlay .cancel-btn');

         expect(connection.disconnect).toHaveBeenCalled();
         expect(onWinscopeEventSpy)
             .toHaveBeenCalledWith(jasmine.any(AppResetRequest));
       });

    it('retries connection on retry button click in error overlay',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         spyOn(connection, 'connect').and.returnValue(Promise.resolve());
         spyOn(connection, 'serverUrl').and.returnValue(serverUrl);

         component.dataLoaded.set(true);
         await setConnectionState(ExternalTraceConnectionState.ERROR);

         await dom.findAndClick('.landing-overlay .retry-btn');
         expect(connection.connect).toHaveBeenCalledWith(serverUrl);
       });

    it('returns success uploadInfoBanner when connected to external trace processor',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         component.showDataLoadedElements.set(false);
         await setConnectionState(ExternalTraceConnectionState.CONNECTED);

         expect(component.uploadInfoBanner()).toEqual({
           text: 'Connected to external trace processor',
           type: 'success',
           buttons: [
             {
               label: 'Disconnect',
               color: 'warn',
               id: InfoBannerAction.DISCONNECT,
             },
           ],
         });
       });

    it('returns warning uploadInfoBanner when reconnecting to external trace processor',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         component.showDataLoadedElements.set(false);
         await setConnectionState(ExternalTraceConnectionState.RECONNECTING);

         expect(component.uploadInfoBanner()).toEqual({
           text: 'Connection lost. Reconnecting to external trace processor...',
           type: 'warning',
           buttons: [
             {
               label: 'Disconnect',
               color: 'warn',
               id: InfoBannerAction.DISCONNECT,
             },
           ],
         });
       });

    it('returns error uploadInfoBanner when external trace processor connection is lost',
       async () => {
         spyOn(component.mediator, 'onWinscopeEvent');

         component.dataLoaded.set(false);
         component.showDataLoadedElements.set(false);
         await setConnectionState(ExternalTraceConnectionState.ERROR);

         expect(component.uploadInfoBanner()).toEqual({
           text: 'External trace processor disconnected unexpectedly.',
           type: 'error',
           buttons: [
             {
               label: 'Retry',
               color: 'primary',
               id: InfoBannerAction.RETRY,
             },
             {
               label: 'Disconnect',
               color: 'warn',
               id: InfoBannerAction.DISCONNECT,
             },
           ],
         });
       });

    it('reconnects to external trace processor on retry banner button click',
       async () => {
         spyOn(connection, 'connect').and.returnValue(Promise.resolve());
         spyOn(connection, 'serverUrl').and.returnValue(serverUrl);

         await component.onInfoBannerButtonClick(InfoBannerAction.RETRY);
         expect(connection.connect).toHaveBeenCalledWith(serverUrl);
       });

    it('disconnects from external trace processor on disconnect banner button click',
       async () => {
         const onWinscopeEventSpy =
             spyOn(component.mediator, 'onWinscopeEvent');
         spyOn(connection, 'disconnect');

         await component.onInfoBannerButtonClick(InfoBannerAction.DISCONNECT);
         expect(connection.disconnect).toHaveBeenCalled();
         expect(onWinscopeEventSpy)
             .toHaveBeenCalledWith(
                 jasmine.any(AppResetRequest),
             );
       });

    it('does not disable UI when connection lost before data loaded',
       async () => {
         component.dataLoaded.set(false);
         component.showDataLoadedElements.set(false);
         await setConnectionState(ExternalTraceConnectionState.ERROR);
         dom.get('mat-drawer-container')
             .checkClassName('disabled-component', false);
       });

    it('loads external traces when connected to external trace processor',
       async () => {
         const onWinscopeEventSpy =
             spyOn(component.mediator, 'onWinscopeEvent');
         spyOn(connection, 'connect').and.returnValue(Promise.resolve());
         spyOn(connection, 'disconnect');

         expect(component.dataLoaded()).toBeFalse();
         await setConnectionState(ExternalTraceConnectionState.CONNECTED);
         expect(onWinscopeEventSpy)
             .toHaveBeenCalledWith(
                 jasmine.any(AppLoadExternalTracesRequest),
             );
       });

    it('shows warning when loading external traces fails', async () => {
      const onWinscopeEventSpy =
          spyOn(component.mediator, 'onWinscopeEvent')
              .and.callFake(async (event) => {
                if (event instanceof AppLoadExternalTracesRequest) {
                  throw new Error('Loading failed');
                }
              });
      spyOn(connection, 'connect').and.returnValue(Promise.resolve());
      spyOn(connection, 'disconnect');

      expect(component.dataLoaded()).toBeFalse();
      await setConnectionState(ExternalTraceConnectionState.CONNECTED);
      expect(onWinscopeEventSpy)
          .toHaveBeenCalledWith(
              new ShowTraceUploadWarning(
                  'Failed to connect to external trace processor: Loading failed',
                  ),
          );
    });

    async function setupTraceViewWithExternalTp() {
      await goToTraceView();
      expect(component.dataLoaded()).toBeTrue();

      const onWinscopeEventSpy = spyOn(component.mediator, 'onWinscopeEvent');
      spyOn(connection, 'connect').and.returnValue(Promise.resolve());
      spyOn(connection, 'disconnect');
      spyOn(connection, 'serverUrl').and.returnValue(serverUrl);
      return onWinscopeEventSpy;
    }

    async function setConnectionState(
        state: ExternalTraceConnectionState,
    ) {
      connection.connectionState.set(state);
      await dom.whenStable();
    }
  });

  async function goToTraceView() {
    await buildTraces();
    await component.timelineData.initialize(new Traces(), undefined, converter);
    component.dataLoaded.set(true);
    await showDataLoadedElements();
  }

  async function updateFilenameInputAndDownloadTraces(
      name: string,
      valid: boolean,
  ) {
    await dom.findAndDispatchInput('.file-name-input-field', name);
    await dom.findAndClick('.check-button');

    const saveButton = dom.get('.save-button');
    if (valid) {
      expect(dom.find('.download-file-info')).toBeDefined();
      saveButton.checkDisabled(false);
      await clickDownloadTracesButton();
    } else {
      expect(dom.find('.download-file-info')).toBeUndefined();
      saveButton.checkDisabled(true);
    }
  }

  async function clickDownloadTracesButton() {
    await dom.findAndClick('.save-button');
  }

  async function clickEditFilenameButton() {
    await dom.findAndClick('.edit-button');
  }

  function checkHomepage() {
    expect(dom.find('.welcome-info')).toBeDefined();
    expect(dom.find('.collect-traces-card')).toBeDefined();
    expect(dom.find('.upload-traces-card')).toBeDefined();
    expect(dom.find('.viewers')).toBeUndefined();
    expect(dom.find('.upload-new')).toBeUndefined();
    expect(dom.find('timeline')).toBeUndefined();
    checkPermanentHeaderItems();
  }

  function checkTraceViewPage() {
    expect(dom.find('.welcome-info')).toBeUndefined();
    expect(dom.find('.save-button')).toBeDefined();
    expect(dom.find('.collect-traces-card')).toBeUndefined();
    expect(dom.find('.upload-traces-card')).toBeUndefined();
    expect(dom.find('.viewers')).toBeDefined();
    expect(dom.find('.upload-new')).toBeDefined();
    expect(dom.find('timeline')).toBeDefined();
    checkPermanentHeaderItems();
  }

  function checkPermanentHeaderItems() {
    expect(dom.find('.app-title')).toBeDefined();
    expect(dom.find('.shortcuts')).toBeDefined();
    expect(dom.find('.documentation')).toBeDefined();
    expect(dom.find('.report-bug')).toBeDefined();
    expect(dom.find('.dark-mode')).toBeDefined();
  }

  async function showDataLoadedElements() {
    component.showDataLoadedElements.set(true);
    await dom.whenStable();
  }

  async function sendOnViewersLoadedEvent(viewers: AngularViewer[] = []) {
    await buildTraces();
    await component.onWinscopeEvent(new ViewersLoaded(viewers));
  }

  async function buildTraces() {
    await component.loadedFileData.addFiles(
        {
          legacy: [],
          nonPerfetto: [
            new TestFileReaderAndParserBuilder()
                .setTimestamps([makeRealTimestamp(BigInt(1))])
                .setType(TraceType.SCREEN_RECORDING)
                .build(),
          ],
          perfetto: [],
          lostPerfettoPackets: 0,
          traceTypesWithParsingErrors: new Map(),
          metadata: {},
          traceGeometryData: new TraceGeometryData(),
          warnings: [],
        },
        FilesSource.TEST,
    );
    await component.loadedFileData.buildTraces(false, undefined);
    await component.loadedFileData.buildTraces(false, undefined);
  }

  function cleanUpSnackbar() {
    dom.findByToken(MatSnackBar)?.dismiss();
    dom.findAllInDocument('snack-bar')
        .forEach((bar) => bar.getHTMLElement().remove());
    dom.findAllInDocument('.cdk-overlay-container').forEach((overlay) => {
      overlay.getHTMLElement().innerHTML = '';
    });
    dom.findByToken(SnackBarOpener)?.clear();
    UserNotifier.clear();
    UserNotifier.setNotificationListener({
      onNotifications: () => {},
    });
  }
});

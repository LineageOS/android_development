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
import {CommonModule, Location} from '@angular/common';
import {ChangeDetectorRef, Component, computed, effect, ErrorHandler, inject, NgZone, resource, signal, viewChild, ViewEncapsulation,} from '@angular/core';
import {FormControl, FormsModule, ReactiveFormsModule, Validators,} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatDialog, MatDialogModule} from '@angular/material/dialog';
import {MatDividerModule} from '@angular/material/divider';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatInputModule} from '@angular/material/input';
import {MatMenuModule} from '@angular/material/menu';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatToolbarModule} from '@angular/material/toolbar';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Title} from '@angular/platform-browser';
import {GlobalErrorHandler} from '@app/global_error_handler';
import {Mediator} from '@app/mediator';
import {ViewerSearch} from '@app/search/viewer_search';
import {MatDrawer, MatDrawerContainer, MatDrawerContent,} from '@app/shared/bottomnav/bottom_drawer_component';
import {WarningDialogComponent, WarningDialogData, WarningDialogResult,} from '@app/shared/dialog/warning_dialog_component';
import {ShortcutsComponent} from '@app/shared/shortcuts_panel/shortcuts_component';
import {SnackBarOpener} from '@app/shared/snackbar/snack_bar_opener';
import {TimelineComponent} from '@app/shared/timeline/timeline_component';
import {UserGuideComponent} from '@app/shared/user_guide/user_guide_component';
import {CollectTracesComponent} from '@app/trace_collection/collect_traces_component';
import {InfoBanner, InfoBannerAction, UploadTracesComponent,} from '@app/trace_loading/upload_traces_component';
import {DOWNLOAD_FILENAME_REGEX} from '@common/io';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {PersistentStore} from '@common/store/persistent_store';
import {Store} from '@common/store/store';
import {Timestamp} from '@common/time/time';
import {TimestampConverter} from '@common/time/timestamp_converter';
import {getRootUrl} from '@common/window';
import {Downloader} from '@compat/download';
import {globalConfig} from '@compat/global_config';
import {getLogger} from '@compat/logging';
import {getPerfettoTraceDescriptors, PerfettoTypedefExtension,} from '@compat/protobuf';
import {trySanitizeUrl} from '@compat/safevalues';
import {windowOpen} from '@compat/safevalues/dom';
import {CrossToolProtocol} from '@cross_tool/cross_tool_protocol';
import {IssueTrackerUrlResolver} from '@cross_tool/issue_tracker_url_resolver';
import {RemoteArtifactUrlResolver} from '@cross_tool/remote_artifact_url_resolver';
import {TraceParamUrlResolver} from '@cross_tool/trace_param_url_resolver';
import {Analytics} from '@logging/analytics';
import {ProgressListener} from '@messaging/progress_listener';
import {UserWarning} from '@messaging/user_warning';
import {WinscopeEvent} from '@messaging/winscope_event';
import {WinscopeEventListener} from '@messaging/winscope_event_listener';
import {UserNotifier} from '@services/user_notifier';
import {Registry} from '@trace/proto_utils/tampered_message_type';
import {FileReader} from '@trace_api/file_reader';
import {findCorrespondingEntry} from '@trace_api/trace_entry_finder';
import {ActiveTraceChanged, ShowTraceUploadWarning, TracePositionUpdate, TraceSearchRequest,} from '@trace_api/trace_events';
import {TraceType} from '@trace_api/trace_type';
import {Traces} from '@trace_api/traces';
import {AdbFiles} from '@trace_collection/adb_files';
import {AppFilesCollected, AppFilesUploaded, AppInitialized, AppLoadExternalTracesRequest, AppRefreshDumpsRequest, AppResetRequest, AppTraceViewRequest,} from '@ui/shared/events/app_events';
import {ActiveSearchQueriesUpdate, BookmarksChanged, BugreportFileSelected, BugreportFileSelectionRequest, DarkModeToggled,} from '@ui/shared/events/misc_events';
import {GlobalTabSwitchRequest, TabbedViewSwitchRequest,} from '@ui/shared/viewers/tabbed_view_events';
import {TimelineData} from '@ui/timeline/timeline_data';
import {LoadedFileData} from '@ui/trace_loading/loaded_file_data';
import {ParsingErrorType} from '@ui/trace_loading/parsing_error_type';
import {makeWarningExternalTraceProcessorMp4Only} from '@ui/trace_loading/warnings';
import {AppUrlParser} from '@url_parser/app_url_parser';
import {RequestData} from '@url_parser/url_request_data';

import {ExternalTpConnection, ExternalTraceConnectionState,} from './external_tp_connection';
import {isInsideWinscopeProxyFrame} from './iframe_helper';
import {ASSISTANT_SERVICE_TOKEN, AssistantInterface, SessionStateProvider} from './plugins/assistant_interface';
import {RemoteTraceBootstrapper} from './remote_trace_bootstrapper';
import {ShareLinkBuilder} from './share_link_builder';
import {AngularViewer} from './shared/angular_viewer';
import {TraceViewComponent} from './trace_view_component';
import {ViewersLoaded, ViewersUnloaded} from './viewers_events';

/**
 * The root component of the Winscope app.
 */
@Component({
  selector: 'app-root',
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule,
    ClipboardModule,
    FormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatTooltipModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatMenuModule,
    MatCheckboxModule,
    ReactiveFormsModule,
    MatProgressBarModule,
    MatDividerModule,
    MatDialogModule,
    MatDrawer,
    MatDrawerContainer,
    MatDrawerContent,
    TraceViewComponent,
    TimelineComponent,
    CollectTracesComponent,
    UploadTracesComponent,
    UserGuideComponent,
  ],
  providers: [Title, {provide: ErrorHandler, useClass: GlobalErrorHandler}],
  templateUrl: './app_component.ng.html',
  styleUrls: ['app_component.scss'],
})
export class AppComponent implements WinscopeEventListener,
                                     SessionStateProvider {
  // Injected Services
  readonly changeDetectorRef = inject(ChangeDetectorRef);
  readonly externalTpConnection = inject(ExternalTpConnection);
  readonly assistantService: AssistantInterface|undefined =
      inject(ASSISTANT_SERVICE_TOKEN, {optional: true}) || undefined;

  private readonly pageTitle = inject(Title);
  private readonly ngZone = inject(NgZone);
  private readonly dialog = inject(MatDialog);
  private readonly location = inject(Location);

  // View Children
  readonly uploadTracesComponent = viewChild(UploadTracesComponent);
  readonly collectTracesComponent = viewChild(CollectTracesComponent);
  readonly traceViewComponent = viewChild(TraceViewComponent);
  readonly timelineComponent = viewChild(TimelineComponent);

  // Regular Properties
  readonly TRACE_UPLOAD_DISABLED_EXTERNAL_TP_MSG =
      'Trace upload is disabled while connected to an external trace processor.';
  readonly TRACE_DOWNLOAD_DISABLED_EXTERNAL_TP_MSG =
      'Downloading traces is not supported when connected to an external trace processor.';
  title = 'winscope';
  timelineData = new TimelineData();
  initialTimelineTabTraceType: TraceType|undefined;
  remoteTraceBootstrapper = new RemoteTraceBootstrapper(
      [
        new RemoteArtifactUrlResolver(),
        new IssueTrackerUrlResolver(() => this.showPopupBlockedDialog()),
        new TraceParamUrlResolver(),
      ],
      [
        new TraceParamUrlResolver(),
      ],
  );
  crossToolProtocol: CrossToolProtocol;
  persistentStore = new PersistentStore();
  viewers: AngularViewer[] = [];
  loadedFileData: LoadedFileData;
  mediator: Mediator;
  currentTimestamp?: Timestamp;
  appStorage: Store;
  filenameFormControl = new FormControl(
      'winscope',
      Validators.compose([
        Validators.required,
        Validators.pattern(DOWNLOAD_FILENAME_REGEX),
      ]),
  );
  private sendRefreshDumpsRequest = false;

  private readonly urlParser = new AppUrlParser(window.location.search);

  downloadZip: (blob: Blob, fileName: string) => Promise<void> = async (
      blob: Blob,
      fileName: string,
      ) => {
    await new Downloader().downloadZip(blob, fileName);
  };

  ExternalTraceConnectionState = ExternalTraceConnectionState;

  // Writable Signals
  readonly dataLoaded = signal(false);
  readonly showDataLoadedElements = signal(false);
  readonly showUserGuide = signal(false);
  readonly isBeta = signal(
      /(staging|autopush)/.test(window.location.hostname),
  );
  readonly collapsedTimelineHeight = signal(0);
  readonly isEditingFilename = signal(false);
  readonly canShareLocation = signal(false);
  readonly canShareBookmarks = signal(false);
  readonly canShareQueries = signal(false);
  readonly shareLocation = signal(true);
  readonly shareBookmarks = signal(true);
  readonly shareSearchQueries = signal(true);
  readonly generatedShareLink = signal('');
  readonly isDarkModeOn = signal(false);
  readonly downloadProgress = signal<number|undefined>(undefined);
  readonly initialRequestData = resource({
    loader: async () => await this.getEncodedRequestData(),
  });
  readonly parentOrigin = signal<string|undefined>(
      this.urlParser.getReportedParentOrigin() ?? undefined,
  );

  // Computed Signals
  readonly showShareOptionsContainer = computed(() => {
    return (
        this.canShareLocation() || this.canShareBookmarks() ||
        this.canShareQueries());
  });
  readonly shareLinkBuilder = computed(() => {
    return new ShareLinkBuilder(
        this.initialRequestData.value(),
        this.parentOrigin(),
        this.isInsideWinscopeProxyFrame(),
        this.urlParser.getIssueId(),
        this.urlParser.getAttachmentIds(),
        this.urlParser.getSourceType(),
    );
  });
  readonly canShareLink = computed(
      () => this.shareLinkBuilder().canShareLink(),
  );
  readonly logoUrl = computed(() => {
    const logoPath =
        this.isDarkModeOn() ? 'logo_dark_mode.svg' : 'logo_light_mode.svg';
    return getRootUrl() + logoPath;
  });

  readonly isExternalTraceProcessorConnected = computed(() => {
    const state = this.externalTpConnection.connectionState();
    return state !== ExternalTraceConnectionState.DISCONNECTED;
  });

  readonly uploadInfoBanner = computed<InfoBanner|undefined>(() => {
    const state = this.externalTpConnection.connectionState();
    if (state === ExternalTraceConnectionState.CONNECTED) {
      return {
        text: 'Connected to external trace processor',
        type: 'success',
        buttons: [
          {
            label: 'Disconnect',
            color: 'warn',
            id: InfoBannerAction.DISCONNECT,
          },
        ],
      };
    }
    if (state === ExternalTraceConnectionState.RECONNECTING) {
      return {
        text: 'Connection lost. Reconnecting to external trace processor...',
        type: 'warning',
        buttons: [
          {
            label: 'Disconnect',
            color: 'warn',
            id: InfoBannerAction.DISCONNECT,
          },
        ],
      };
    }
    if (state === ExternalTraceConnectionState.ERROR) {
      return {
        text: this.externalTpConnection.connectionError() ||
            'External trace processor disconnected unexpectedly.',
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
      };
    }
    return undefined;
  });

  readonly isOverlayLoading = computed(() => {
    const state = this.externalTpConnection.connectionState();
    if (state === ExternalTraceConnectionState.CONNECTING) {
      return true;
    }
    if (this.dataLoaded() &&
        (state === ExternalTraceConnectionState.RECONNECTING ||
         state === ExternalTraceConnectionState.ERROR)) {
      return true;
    }
    return false;
  });

  readonly isFullUiDisabled = computed(() => {
    return (
        this.dataLoaded() &&
        (this.externalTpConnection.connectionState() ===
             ExternalTraceConnectionState.ERROR ||
         this.externalTpConnection.connectionState() ===
             ExternalTraceConnectionState.RECONNECTING));
  });

  readonly isRemovingTracesDisabled = computed(() => {
    const state = this.externalTpConnection.connectionState();
    return (
        state === ExternalTraceConnectionState.ERROR ||
        state === ExternalTraceConnectionState.RECONNECTING);
  });

  readonly overlayLoadingMessage = computed(() => {
    const state = this.externalTpConnection.connectionState();
    if (state === ExternalTraceConnectionState.RECONNECTING) {
      return 'Lost connection - retrying...';
    }
    if (state === ExternalTraceConnectionState.ERROR) {
      return 'Lost connection to external trace processor.';
    }
    return 'Connecting to external trace processor...';
  });

  readonly overlayCancelButtonLabel = computed(() => {
    const state = this.externalTpConnection.connectionState();
    if (state === ExternalTraceConnectionState.RECONNECTING ||
        state === ExternalTraceConnectionState.ERROR) {
      return 'Return to homepage';
    }
    return 'Cancel';
  });

  readonly isTraceCollectionDisabled = computed(() => {
    return (
        this.externalTpConnection.connectionState() !==
            ExternalTraceConnectionState.DISCONNECTED ||
        this.dataLoaded());
  });

  readonly traceCollectionDisabledTooltip = computed(() => {
    if (this.externalTpConnection.connectionState() !==
        ExternalTraceConnectionState.DISCONNECTED) {
      return 'Trace collection is disabled while connected to an external trace processor.';
    }
    if (this.dataLoaded()) {
      return 'Trace collection is disabled while viewing traces.';
    }
    return '';
  });

  getTimelineData(): TimelineData {
    return this.timelineData;
  }

  getTimestampConverter(): TimestampConverter {
    return this.loadedFileData.getTimestampConverter();
  }

  getTraces(): Traces {
    try {
      return this.loadedFileData.getTraces();
    } catch (e) {
      throw new Error('Traces not loaded yet');
    }
  }

  readonly showFireEmoji: boolean;
  readonly showWaterEmoji: boolean;

  constructor() {
    UserNotifier.setNotificationListener(inject(SnackBarOpener));
    const username =
        document.querySelector('app-root')?.getAttribute('data-username') ?? '';
    const officialEasterEggTesters = ['pablogamito', 'priyankaspatel'];
    const fireUsers = ['cosminbaies', 'fstern'];
    const isFireUser = officialEasterEggTesters.includes(username) ||
        fireUsers.includes(username);
    this.showFireEmoji = isFireUser;

    const waterUsers = ['rgl'];
    const isWaterUser = officialEasterEggTesters.includes(username) ||
        waterUsers.includes(username);
    this.showWaterEmoji = isWaterUser;

    if (isFireUser) {
      UserNotifier
          .add(
              new UserWarning('flammable', 'Warning: Winscope is flammable!'),
              )
          .notify();
    } else if (isWaterUser) {
      UserNotifier
          .add(
              new UserWarning(
                  'waterproof', 'Warning: Winscope is not waterproof!'),
              )
          .notify();
    }
    this.loadedFileData = new LoadedFileData();
    this.assistantService?.setSessionStateProvider?.(this);
    this.crossToolProtocol = new CrossToolProtocol(
        this.loadedFileData.getTimestampConverter(),
    );
    this.mediator = new Mediator(
        this.loadedFileData,
        this.timelineData,
        this.remoteTraceBootstrapper,
        this.crossToolProtocol,
        this,
        this.persistentStore,
        this.assistantService,
    );
    effect(() => {
      const request = this.initialRequestData.value();
      const isLoading = this.initialRequestData.isLoading();
      if (!isLoading) {
        this.updateShareLink();
      }
    });

    this.updateShareState();

    const storeDarkMode = this.persistentStore.get('dark-mode');
    const prefersDarkQuery = window.matchMedia?.(
        '(prefers-color-scheme: dark)',
    );
    this.setDarkMode(
        storeDarkMode ? storeDarkMode === 'true' : prefersDarkQuery.matches,
    );

    const isProdMode = globalConfig.isProdMode();

    this.appStorage =
        isProdMode ? new PersistentStore() : new InMemoryStorage();

    window.onunhandledrejection = (evt) => {
      Analytics.Error.logGlobalException(evt.reason);
    };

    if (isProdMode) {
      window.addEventListener('beforeunload', (event) => {
        if (this.dataLoaded()) {
          event.preventDefault();
          event.returnValue = '';
        }
      });
    }

    effect(async () => {
      const state = this.externalTpConnection.connectionState();
      const traceUrl = this.urlParser.getTraceUrl();
      if (state === ExternalTraceConnectionState.CONNECTED &&
          !this.dataLoaded()) {
        try {
          await this.mediator.onWinscopeEvent(
              new AppLoadExternalTracesRequest(),
          );
        } catch (error) {
          await this.mediator.onWinscopeEvent(
              new ShowTraceUploadWarning(
                  `Failed to connect to external trace processor: ${
                      (error as Error).message}`,
                  ),
          );
        }
      }
    });

    effect(() => {
      if (!this.showUserGuide()) {
        return;
      }
      const activeTrace = this.timelineData.getActiveTrace();
      if (!activeTrace) {
        return;
      }
      let hasEntry = false;
      const currentPosition = this.timelineData.getCurrentPosition();
      if (currentPosition) {
        hasEntry = !!findCorrespondingEntry(activeTrace, currentPosition);
      }
      if (!hasEntry) {
        const firstEntry = activeTrace.getEntry(0);
        void this.mediator.onWinscopeEvent(
            TracePositionUpdate.fromTraceEntry(firstEntry, true),
        );
      }
    });
  }

  async ngAfterViewInit() {
    const registry = Registry.getInstance();
    registry.setTypedefExtension(PerfettoTypedefExtension);
    const {name, descriptors} = await getPerfettoTraceDescriptors();
    Registry.getInstance().parseDescriptors(name, descriptors);
    this.setComponentsToMediator();
    await this.mediator.onWinscopeEvent(new AppInitialized());

    const traceProcessorUrl = this.urlParser.getTraceProcessorUrl();
    if (traceProcessorUrl) {
      try {
        await this.externalTpConnection.connect(traceProcessorUrl);
      } catch (error) {
        await this.mediator.onWinscopeEvent(
            new ShowTraceUploadWarning(
                `Failed to connect to external trace processor: ${
                    (error as Error).message}`,
                ),
        );
      }
    }
  }

  ngAfterViewChecked() {
    this.setComponentsToMediator();

    if (this.sendRefreshDumpsRequest) {
      this.sendRefreshDumpsRequest = false;
      this.mediator.onWinscopeEvent(new AppRefreshDumpsRequest());
    }
  }

  async onRemoveTrace(reader: FileReader) {
    this.loadedFileData.removeFileReader(reader);
    if (this.loadedFileData.getLoadedFileReaders().length === 0) {
      await this.onRemoveAllTraces();
    }
    this.changeDetectorRef.detectChanges();
  }

  async onRemoveAllTraces() {
    await this.loadedFileData.onDestroy();
    this.loadedFileData = this.createNewLoadedFileData();
    this.mediator.setLoadedFileData(this.loadedFileData);
    this.changeDetectorRef.detectChanges();
  }

  onCollapsedTimelineSizeChanged(height: number) {
    this.collapsedTimelineHeight.set(height);
  }

  async setDarkMode(enabled: boolean) {
    document.body.classList.toggle('dark-mode', enabled);
    this.persistentStore.add('dark-mode', `${enabled}`);
    this.isDarkModeOn.set(enabled);
    await this.mediator.onWinscopeEvent(new DarkModeToggled(enabled));
  }

  onPencilIconClick() {
    this.isEditingFilename.set(true);
  }

  trySubmitFilename() {
    if (this.filenameFormControl.invalid) {
      return;
    }
    this.isEditingFilename.set(false);
    this.pageTitle.setTitle(`Winscope | ${this.filenameFormControl.value}`);
  }

  async onDownloadTracesButtonClick(progressListener: ProgressListener = this) {
    if (this.filenameFormControl.invalid) {
      return;
    }
    const archiveBlob =
        await this.loadedFileData.makeZipArchiveWithLoadedTraceFiles(
            (perc: number) => {
              progressListener.onProgressUpdate('Downloading', 90 * perc);
            },
        );
    let baseFilename = (this.showDataLoadedElements() ?
                            this.filenameFormControl.value :
                            this.loadedFileData.getDownloadArchiveFilename()) ??
        LoadedFileData.DEFAULT_DOWNLOAD_ARCHIVE_NAME;
    baseFilename = LoadedFileData.addWinscopeSuffix(baseFilename);
    const archiveFilename = `${baseFilename}.zip`;
    await this.downloadTraces(archiveBlob, archiveFilename);
    progressListener.onOperationFinished(true);
  }

  async onFilesCollected(files: AdbFiles) {
    await this.mediator.onWinscopeEvent(new AppFilesCollected(files));
    this.changeDetectorRef.detectChanges();
  }

  async onFilesUploaded(files: readonly File[]) {
    await this.mediator.onWinscopeEvent(new AppFilesUploaded([...files]));
    this.changeDetectorRef.detectChanges();
  }

  filterUploadedFiles(files: File[]): File[] {
    if (this.isExternalTraceProcessorConnected()) {
      const mp4Files = files.filter((file) => file.name.endsWith('.mp4'));
      if (mp4Files.length < files.length) {
        UserNotifier.add(makeWarningExternalTraceProcessorMp4Only()).notify();
      }
      return mp4Files;
    }
    return files;
  }

  async onInfoBannerButtonClick(actionId: InfoBannerAction) {
    if (actionId === InfoBannerAction.DISCONNECT) {
      await this.onDisconnectExternalProcessorClick();
    } else if (actionId === InfoBannerAction.RETRY) {
      await this.onRetryExternalProcessorClick();
    }
  }

  async onRefreshDumpsButtonClick() {
    Analytics.Tracing.logRefreshDumps();
    await this.mediator.onWinscopeEvent(new AppResetRequest());
    this.sendRefreshDumpsRequest = true;
  }

  async onUploadNewButtonClick() {
    await this.returnToHomepage();
  }

  async onDisconnectExternalProcessorClick() {
    this.externalTpConnection.disconnect();
    this.clearTraceProcessorUrlParams();
    await this.returnToHomepage();
  }

  private async returnToHomepage() {
    await this.mediator.onWinscopeEvent(new AppResetRequest());
    // Clear trace-specific node expansion states to start clean, while
    // preserving global user options (e.g., dark mode, deselected traces)
    this.persistentStore.clear('treeView');
  }

  async onRetryExternalProcessorClick() {
    const url = this.externalTpConnection.serverUrl();
    if (url) {
      try {
        await this.externalTpConnection.connect(url);
      } catch (error) {
        await this.mediator.onWinscopeEvent(
            new ShowTraceUploadWarning(
                `Failed to reconnect: ${(error as Error).message}`,
                ),
        );
      }
    }
  }

  async cancelOverlayLoading() {
    const state = this.externalTpConnection.connectionState();
    if (state === ExternalTraceConnectionState.CONNECTING ||
        state === ExternalTraceConnectionState.RECONNECTING ||
        state === ExternalTraceConnectionState.ERROR) {
      this.externalTpConnection.disconnect();
      await this.returnToHomepage();
    }
    this.clearTraceProcessorUrlParams();
  }

  private clearTraceProcessorUrlParams() {
    const searchParams = new URLSearchParams(window.location.search);
    searchParams.delete('trace_processor_url');
    searchParams.delete('trace_url');
    this.location.replaceState(
        window.location.pathname,
        searchParams.toString(),
    );
  }

  async onViewTracesButtonClick(discardLegacyFiles: boolean) {
    await this.mediator.onWinscopeEvent(
        new AppTraceViewRequest(discardLegacyFiles),
    );
  }

  onProgressUpdate(_: string, progressPercentage: number|undefined) {
    this.ngZone.run(() => {
      this.downloadProgress.set(progressPercentage);
    });
  }

  onOperationFinished(_: boolean) {
    this.ngZone.run(() => {
      this.downloadProgress.set(undefined);
    });
  }

  async onWinscopeEvent(event: WinscopeEvent) {
    switch (event.constructor) {
      case ViewersLoaded:
        return await this.onViewersLoaded(event as ViewersLoaded);
      case ViewersUnloaded:
        return await this.onViewersUnloaded();
      case BugreportFileSelectionRequest:
        return await this.onBugreportFileSelectionRequest(
            event as BugreportFileSelectionRequest,
        );
      case ActiveSearchQueriesUpdate:
      case ActiveTraceChanged:
      case BookmarksChanged:
      case TracePositionUpdate:
        return this.updateShareState();
      default:
        // no-op
    }
  }

  openShortcutsPanel() {
    this.dialog.open(ShortcutsComponent, {
      height: 'fit-content',
      maxWidth: '860px',
      panelClass: 'shortcuts-panel',
    });
  }

  async showPopupBlockedDialog(): Promise<boolean> {
    return new Promise((resolve) => {
      const dialogRef = this.dialog.open(WarningDialogComponent, {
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
      dialogRef.beforeClosed().subscribe(
          (result: WarningDialogResult|undefined) => {
            resolve(result?.closeActionText === 'Retry');
          });
    });
  }

  goToDocumentation() {
    Analytics.Help.logDocumentationOpened();
    this.goToLink(
        'https://source.android.com/docs/core/graphics/tracing-win-transitions',
    );
  }

  goToBuganizer() {
    Analytics.Help.logBuganizerOpened();
    this.goToLink(
        'https://issuetracker.google.com/issues/new?component=909476');
  }

  toggleDarkMode() {
    const darkMode = this.isDarkModeOn();
    if (!darkMode) {
      Analytics.Settings.logDarkModeEnabled();
    }
    this.setDarkMode(!darkMode);
  }

  isInsideWinscopeProxyFrame(): boolean {
    return isInsideWinscopeProxyFrame(
        this.urlParser.getReportedParentOrigin() ?? undefined,
    );
  }

  getReportedParentOrigin(): string|undefined {
    return this.urlParser.getReportedParentOrigin();
  }

  async getEncodedRequestData(): Promise<RequestData|undefined> {
    return await this.urlParser.getEncodedRequestData();
  }

  openSettings() {
    const parentOrigin = this.getReportedParentOrigin();
    const logger = getLogger('AppComponent');

    if (parentOrigin == null) {
      logger.warn(
          'Provided \'parentOrigin\' is null cannot send request to open settings menu',
      );
      return;
    }

    // Check if inside an iframe
    if (this.isInsideWinscopeProxyFrame()) {
      // Send message to the parent window
      const action: IframeAction = {action: 'openSettings'};
      const data = JSON.stringify(action);
      window.parent.postMessage(data, parentOrigin);
    } else {
      logger.warn(
          'Not inside an iframe...' + window.self.origin + window.top?.origin,
      );
    }
  }

  hasBookmarksToShare(): boolean {
    return (this.timelineComponent()?.bookmarks()?.length ?? 0) > 0;
  }

  hasTimestampToShare(): boolean {
    return this.mediator.getCurrentTimestamp() !== undefined;
  }

  hasQueriesToShare(): boolean {
    return this.getTraceSearchQueries().length > 0;
  }

  updateShareState() {
    this.initialRequestData.reload();
    this.parentOrigin.set(this.getReportedParentOrigin() ?? undefined);
    this.updateShareOptionsVisibility();
  }

  getTraceSearchQueries(): string[] {
    return (
        this.viewers.find((v) => v instanceof ViewerSearch)
            ?.getTraces()
            .flatMap((t) => t.getDescriptors()) ??
        []);
  }

  updateShareLink() {
    const selectedOptions = Object
                                .entries({
                                  location: this.shareLocation(),
                                  bookmarks: this.shareBookmarks(),
                                  searchQueries: this.shareSearchQueries(),
                                })
                                .filter(([_key, value]) => value)
                                .map(([key, _value]) => key);

    const generated = this.shareLinkBuilder().buildShareLink(
        selectedOptions,
        this.mediator.getCurrentTimestamp()?.getValueNs().toString(),
        this.mediator.getActiveTraceType(),
        this.getTraceSearchQueries(),
        this.timelineComponent()?.bookmarks().map(
            (bookmark) => bookmark.getValueNs().toString()) ??
            [],
    );
    this.generatedShareLink.set(generated);
  }

  allTracesAreDumps(): boolean {
    for (const trace of this.timelineData.getTraces()) {
      if (!trace.isDump()) {
        return false;
      }
    }
    return true;
  }

  showCrossToolSyncButton(): boolean {
    return this.crossToolProtocol.isAllowedTimestampSync();
  }

  getCrossToolSyncTooltip(): string {
    const currStatus = this.crossToolProtocol.getAllowTimestampSync();

    return `Cross Tool Sync ${
        this.translateStatus(
            currStatus,
            )} (Click to turn ${this.translateStatus(!currStatus)})`;
  }

  onCrossToolSyncButtonClick() {
    this.crossToolProtocol.setAllowTimestampSync(
        !this.crossToolProtocol.getAllowTimestampSync(),
    );
    Analytics.Settings.logCrossToolSync(
        this.crossToolProtocol.getAllowTimestampSync(),
    );
  }

  getCrossToolSyncButtonColor(): string {
    return this.crossToolProtocol.getAllowTimestampSync() ? 'primary' :
                                                            'accent';
  }

  getTraceTypesWithParsingErrors(): Map<TraceType, ParsingErrorType[]> {
    return this.loadedFileData.getTraceTypesWithParsingErrors();
  }

  combinedWarning(): string|undefined {
    const packetLoss = this.packetLossWarning();
    const traceProcessorError = this.traceProcessorErrorWarning();
    if (packetLoss === undefined && traceProcessorError === undefined) {
      return undefined;
    }

    let combinedWarning = '';
    if (packetLoss !== undefined) {
      combinedWarning += packetLoss;
    }

    if (traceProcessorError !== undefined) {
      if (combinedWarning.length > 0) {
        combinedWarning += ' and ';
        combinedWarning +=
            traceProcessorError[0].toLowerCase() + traceProcessorError.slice(1);
      } else {
        combinedWarning += traceProcessorError;
      }
    } else {
      combinedWarning += ' - data may be incomplete';
    }

    return combinedWarning;
  }

  async showFileSelectionDialog(filenames: string[]) {
    await new Promise<void>((resolve) => {
      this.ngZone.run(() => {
        const data: WarningDialogData = {
          message: `Multiple Perfetto traces found. Select one to process:`,
          actions: [],
          options: filenames,
          closeText: 'Process selected trace',
          singleSelection: true,
        };
        const dialogRef = this.dialog.open(WarningDialogComponent, {
          data,
          disableClose: true,
          panelClass: 'warning-panel',
        });
        dialogRef.beforeClosed().subscribe(
            async (result: WarningDialogResult|undefined) => {
              await this.mediator.onWinscopeEvent(
                  new BugreportFileSelected(result?.selectedOptions[0]),
              );
              resolve();
            });
      });
    });
  }

  private packetLossWarning(): string|undefined {
    const lostPerfettoPackets = this.loadedFileData.getLostPerfettoPackets();
    if (lostPerfettoPackets === 0) {
      return undefined;
    }
    return `${lostPerfettoPackets} Perfetto packet${
        lostPerfettoPackets > 1 ? 's' : ''} lost during tracing`;
  }

  private traceProcessorErrorWarning(): string|undefined {
    const traceTypesWithParsingErrors =
        this.loadedFileData.getTraceTypesWithParsingErrors();
    if (traceTypesWithParsingErrors.size === 0) {
      return undefined;
    }

    const uniqueErrorTypes = new Set(
        Array.from(traceTypesWithParsingErrors.values())
            .flatMap(
                (errorTypes) => errorTypes,
                ),
    );
    if (uniqueErrorTypes.size === 0) {
      return undefined;
    }
    return `Trace processor errors occurred - ${
        Array.from(uniqueErrorTypes).join(', ')}`;
  }

  private async onViewersLoaded(event: ViewersLoaded) {
    this.viewers = event.viewers;
    this.initialTimelineTabTraceType = event.initialTimelineTabTraceType;
    this.filenameFormControl.setValue(
        this.loadedFileData.getDownloadArchiveFilename(),
    );
    this.pageTitle.setTitle(`Winscope | ${this.filenameFormControl.value}`);
    this.isEditingFilename.set(false);

    // some elements e.g. timeline require dataLoaded to be set outside NgZone
    // to render
    this.dataLoaded.set(true);
    this.changeDetectorRef.detectChanges();

    // tooltips must be rendered inside ngZone due to limitation of MatTooltip,
    // therefore toolbar elements controlled by a different boolean
    this.ngZone.run(() => {
      this.showDataLoadedElements.set(true);
    });
    this.updateShareState();

    await this.processInitialRequestData();

    this.checkUserGuide();
  }

  onUserGuideClosed() {
    this.showUserGuide.set(false);
  }

  async onUserGuideStepChanged(traceType: TraceType|undefined) {
    if (traceType !== undefined) {
      if (traceType === TraceType.SEARCH) {
        await this.mediator.onWinscopeEvent(new GlobalTabSwitchRequest());
        return;
      }
      const trace = this.loadedFileData.getTraces().getTrace(traceType);
      if (trace) {
        await this.mediator.onWinscopeEvent(new TabbedViewSwitchRequest(trace));
        if (trace.lengthEntries > 0) {
          const firstEntry = trace.getEntry(0);
          const positionUpdate = TracePositionUpdate.fromTraceEntry(
              firstEntry,
              true,
          );
          await this.mediator.onWinscopeEvent(positionUpdate);
        }
      }
    }
  }

  private async onViewersUnloaded() {
    await this.loadedFileData.onDestroy();
    this.loadedFileData = this.createNewLoadedFileData();
    this.timelineData = new TimelineData();
    this.mediator = new Mediator(
        this.loadedFileData,
        this.timelineData,
        this.remoteTraceBootstrapper,
        this.crossToolProtocol,
        this,
        this.persistentStore,
        this.assistantService || undefined,
    );

    this.dataLoaded.set(false);
    this.showDataLoadedElements.set(false);
    this.pageTitle.setTitle('Winscope');
    this.changeDetectorRef.detectChanges();
    this.updateShareState();
    this.setComponentsToMediator();
  }

  private setComponentsToMediator() {
    this.mediator.setUploadTracesComponent(this.uploadTracesComponent());
    this.mediator.setCollectTracesComponent(this.collectTracesComponent());
    this.mediator.setTraceViewComponent(this.traceViewComponent());
    this.mediator.setTimelineComponent(this.timelineComponent());
  }

  private async onBugreportFileSelectionRequest(
      event: BugreportFileSelectionRequest,
  ) {
    await this.showFileSelectionDialog(event.filenames);
  }

  private async processInitialRequestData() {
    const request = await this.getEncodedRequestData();
    if (!request) {
      return;
    }

    const timelineComponent = this.timelineComponent();
    if (request.bookmarks && timelineComponent) {
      const converter = this.timelineData.getTimestampConverter();
      if (converter) {
        timelineComponent.bookmarks.set(
            request.bookmarks.map(
                (b) => converter.makeTimestampFromNs(BigInt(b)),
                ),
        );
        await this.mediator.onWinscopeEvent(
            new BookmarksChanged(timelineComponent.bookmarks()),
        );
      }
    }

    if (request.timestamp !== undefined) {
      const converter = this.timelineData.getTimestampConverter();
      const timestamp = converter?.makeTimestampFromNs(
          BigInt(request.timestamp),
      );
      if (timestamp !== undefined) {
        const position =
            this.timelineData.makePositionFromActiveTrace(timestamp);
        await this.mediator.onWinscopeEvent(
            new TracePositionUpdate(position, true),
        );
      }
    }

    if (request.searchQueries) {
      for (const query of request.searchQueries) {
        await this.mediator.onWinscopeEvent(new TraceSearchRequest(query));
      }
    }

    if (request.traceType !== undefined) {
      const trace = this.loadedFileData.getTraces().getTrace(request.traceType);
      if (trace) {
        await this.mediator.onWinscopeEvent(new TabbedViewSwitchRequest(trace));
      }
    }
  }

  private updateShareOptionsVisibility() {
    this.canShareLocation.set(this.hasTimestampToShare());
    this.canShareBookmarks.set(this.hasBookmarksToShare());
    this.canShareQueries.set(this.hasQueriesToShare());
  }

  private goToLink(url: string) {
    windowOpen(window, trySanitizeUrl(url), '_blank');
  }

  private translateStatus(status: boolean) {
    return status ? 'ON' : 'OFF';
  }

  private async downloadTraces(blob: Blob, filename: string) {
    await this.downloadZip(blob, filename);
  }

  private createNewLoadedFileData(): LoadedFileData {
    const loadedFileData = new LoadedFileData();
    this.crossToolProtocol.updateTimestampConverter(
        loadedFileData.getTimestampConverter(),
    );
    return loadedFileData;
  }

  private checkUserGuide() {
    if (this.persistentStore.get(UserGuideComponent.STORE_KEY_REPEAT_USER) !==
        'true') {
      this.showUserGuide.set(true);
    }
  }
}

declare interface IframeAction {
  action: string;
}

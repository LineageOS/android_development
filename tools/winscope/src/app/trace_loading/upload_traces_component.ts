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
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatIconModule} from '@angular/material/icon';
import {MatListModule} from '@angular/material/list';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Store} from '@common/store/store';
import {getLogger} from '@compat/logging';
import {LegacyFileReader} from '@legacy_file_readers/common/legacy_file_reader';
import {ProgressListener} from '@messaging/progress_listener';
import {WinscopeEvent} from '@messaging/winscope_event';
import {WinscopeEventListener} from '@messaging/winscope_event_listener';
import {FileReader} from '@trace_api/file_reader';
import {ShowTraceUploadWarning} from '@trace_api/trace_events';
import {TRACE_INFO} from '@trace_api/trace_info';
import {
  getReasonForNoTraceVisualization,
  isTraceTypeWithViewer,
  TraceType,
} from '@trace_api/trace_type';
import {
  AppTraceViewRequest,
  AppTraceViewRequestHandled,
} from '@ui/shared/events/app_events';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {Observable, Subscription} from 'rxjs';

import {LoadProgressComponent} from './load_progress_component';

/**
 * Actions that can be performed from the info banner.
 */
export enum InfoBannerAction {
  RETRY = 'retry',
  DISCONNECT = 'disconnect',
}

/**
 * Button for the info banner.
 */
export interface InfoBannerButton {
  label: string;
  color: 'primary' | 'accent' | 'warn';
  id: InfoBannerAction;
}

/**
 * Info banner to be displayed at the top of the upload traces component.
 * This is used to show a message to the user with an optional button to
 * perform an action.
 */
export interface InfoBanner {
  text: string;
  type: 'success' | 'error' | 'warning' | 'info';
  buttons: InfoBannerButton[];
}

/**
 * A component for uploading traces.
 */
@Component({
  selector: 'upload-traces',
  standalone: true,
  imports: [
    MatCardModule,
    MatButtonModule,
    MatTooltipModule,
    MatCheckboxModule,
    MatIconModule,
    LoadProgressComponent,
    MatListModule,
  ],
  templateUrl: './upload_traces_component.ng.html',
  styleUrls: ['upload_traces_component.scss'],
})
export class UploadTracesComponent
  implements WinscopeEventListener, ProgressListener
{
  TRACE_INFO = TRACE_INFO;
  private changeDetectorRef = inject(ChangeDetectorRef);

  private readonly userReqKeepLegacyFiles = signal(false);
  readonly isLoadingFiles = signal(false);
  readonly progressMessage = signal('');
  readonly progressPercentage = signal<number | undefined>(undefined);
  lastUiProgressUpdateTimeMs?: number;
  readonly viewersLoading = signal(false);
  readonly isProcessing = computed(
    () => this.isLoadingFiles() || this.viewersLoading(),
  );
  readonly warningMessages = signal<string[]>([]);
  readonly shouldKeepLegacyFiles = computed<boolean>(() => {
    const hasLegacy = this.loadedFileReaders().some((reader) =>
      this.isLegacyTrace(reader),
    );
    const hasPerfetto = this.loadedFileReaders().some(
      (reader) => !this.isLegacyTrace(reader),
    );
    if (!hasLegacy) {
      return false;
    }
    if (hasLegacy && !hasPerfetto) {
      return true;
    }
    return this.userReqKeepLegacyFiles();
  });

  readonly legacyTraceWarningTooltip =
    'This trace has a legacy format. ' +
    'If "Keep legacy traces" is selected, this trace will be converted ' +
    'to a Perfetto trace when you click "View traces".';

  readonly loadedFileReaders = input.required<readonly FileReader[]>();
  readonly storage = input.required<Store>();
  readonly infoBanner = input<InfoBanner | undefined>();
  readonly dropBoxText = input<string>(
    'Drag your Winscope file(s) or click to upload',
  );
  readonly fileFilter = input<(files: File[]) => File[]>();
  readonly disabled = input<boolean>(false);
  readonly disabledTooltip = input<string>('');
  readonly isRemovingTracesDisabled = input<boolean>(false);

  readonly filesUploaded = output<readonly File[]>();
  readonly viewTracesButtonClick = output<boolean>();
  readonly downloadTracesClick = output<void>();
  readonly removeTrace = output<FileReader>();
  readonly removeAllTraces = output<void>();
  readonly infoBannerButtonClick = output<InfoBannerAction>();

  readonly hasLoadedFiles = computed<boolean>(() => {
    return (this.loadedFileReaders().length ?? 0) > 0;
  });

  readonly hasLoadedFilesWithViewers = computed<boolean>(() => {
    return this.loadedFileReaders().some((reader) => {
      return isTraceTypeWithViewer(reader.getTraceType());
    });
  });

  readonly isViewTracesButtonDisabled = computed<boolean>(() => {
    return (
      this.viewersLoading() ||
      !this.hasLoadedFilesWithViewers() ||
      this.isRemovingTracesDisabled()
    );
  });

  readonly isKeepLegacyTracesBoxDisabled = computed<boolean>(() => {
    if (this.isViewTracesButtonDisabled()) {
      return true;
    }
    const hasLegacy = this.loadedFileReaders().some((reader) =>
      this.isLegacyTrace(reader),
    );
    const hasPerfetto = this.loadedFileReaders().some(
      (reader) => !this.isLegacyTrace(reader),
    );
    return !(hasLegacy && hasPerfetto);
  });

  // Keep track of "discard" state instead of "keep" state for backwards
  // compatibility with existing users' store.
  private readonly discardLegacyStoreKey = 'discardLegacyFiles';

  private destroyRef = inject(DestroyRef);

  private progressSub?: Subscription;

  setProgressObservable(obs: Observable<ProgressUpdate> | undefined): void {
    this.progressSub?.unsubscribe();
    this.progressSub = obs
      ?.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((update) => {
        if (update.success !== undefined) {
          this.onOperationFinished();
        } else {
          this.onProgressUpdate(update.message, update.percentage);
        }
      });
  }

  ngOnInit() {
    const storage = this.storage();
    const storedValue = storage.get(this.discardLegacyStoreKey);
    this.userReqKeepLegacyFiles.set(storedValue === 'false');
    this.removeAllTraces.emit();
    this.clearAllWarnings();
  }

  updateKeepLegacyTraces() {
    this.userReqKeepLegacyFiles.update((val) => !val);
    this.storage().add(
      this.discardLegacyStoreKey,
      (!this.userReqKeepLegacyFiles()).toString(),
    );
  }

  clearAllWarnings() {
    this.warningMessages.set([]);
  }

  async onWinscopeEvent(event: WinscopeEvent) {
    switch (event.constructor) {
      case AppTraceViewRequest:
        return await this.onAppTraceViewRequest();
      case AppTraceViewRequestHandled:
        return await this.onAppTraceViewRequestHandled();
      case ShowTraceUploadWarning:
        return await this.onShowTraceUploadWarning(
          event as ShowTraceUploadWarning,
        );
      default:
        getLogger('UploadTracesComponent').trace(
          'Not processing event ' + event.constructor.name,
        );
    }
  }

  onProgressUpdate(
    message: string | undefined,
    progressPercentage: number | undefined,
  ) {
    if (
      !LoadProgressComponent.canUpdateComponent(this.lastUiProgressUpdateTimeMs)
    ) {
      return;
    }
    this.isLoadingFiles.set(true);
    this.progressMessage.set(message ? message : 'Loading...');
    this.progressPercentage.set(progressPercentage);
    this.lastUiProgressUpdateTimeMs = Date.now();
    this.changeDetectorRef.markForCheck();
  }

  onOperationFinished() {
    this.isLoadingFiles.set(false);
    this.lastUiProgressUpdateTimeMs = undefined;
    this.changeDetectorRef.markForCheck();
  }

  onInputFiles(event: Event) {
    if (this.disabled() || this.viewersLoading()) {
      return;
    }
    const files = this.getInputFiles(event);
    const filtered = this.filterFiles(files);
    if (filtered.length === 0) return;
    this.filesUploaded.emit(filtered);
  }

  onViewTracesButtonClick() {
    this.viewTracesButtonClick.emit(this.shouldKeepLegacyFiles());
  }

  onClearButtonClick() {
    if (this.isRemovingTracesDisabled()) return;
    this.removeAllTraces.emit();
    this.clearAllWarnings();
    this.onOperationFinished();
  }

  onFileDragIn(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  onFileDragOut(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  onFileDrop(e: DragEvent) {
    if (this.disabled() || this.viewersLoading()) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const droppedFiles = e.dataTransfer?.files;
    if (!droppedFiles) return;
    const filtered = this.filterFiles(Array.from(droppedFiles));
    if (filtered.length === 0) return;
    this.filesUploaded.emit(filtered);
  }

  private filterFiles(files: File[]): File[] {
    const filter = this.fileFilter();
    if (filter) {
      return filter(files);
    }
    return files;
  }

  onRemoveTrace(event: MouseEvent, reader: FileReader) {
    if (this.isRemovingTracesDisabled()) return;
    event.preventDefault();
    event.stopPropagation();
    this.removeTrace.emit(reader);
    this.onOperationFinished();
  }

  canVisualizeTrace(traceType: TraceType): boolean {
    return isTraceTypeWithViewer(traceType);
  }

  isLegacyTrace(reader: FileReader): boolean {
    return (reader as LegacyFileReader).convertToPerfettoPackets !== undefined;
  }

  cannotVisualizeTraceTooltip(traceType: TraceType): string {
    return getReasonForNoTraceVisualization(traceType);
  }

  clearWarning(index: number) {
    this.warningMessages.update((msgs) => {
      const newMsgs = [...msgs];
      newMsgs.splice(index, 1);
      return newMsgs;
    });
  }

  private getInputFiles(event: Event): File[] {
    const files: FileList | null = (event?.target as HTMLInputElement)?.files;
    if (!files || !files[0]) {
      return [];
    }
    return Array.from(files);
  }

  private async onAppTraceViewRequest() {
    this.viewersLoading.set(true);
  }

  private async onAppTraceViewRequestHandled() {
    this.viewersLoading.set(false);
  }

  private async onShowTraceUploadWarning(event: ShowTraceUploadWarning) {
    if (event.message && !this.warningMessages().includes(event.message)) {
      this.warningMessages.update((msgs) => [...msgs, event.message]);
    }
  }
}

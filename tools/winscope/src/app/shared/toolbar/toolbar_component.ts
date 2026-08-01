/*
 * Copyright (C) 2026 The Android Open Source Project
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
import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  NgZone,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import {FormsModule} from '@angular/forms';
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
import {ExternalTraceConnectionState} from '@app/shared/helpers/external_tp_connection';
import {ShortcutsComponent} from '@app/shared/shortcuts_panel/shortcuts_component';
import {Timestamp} from '@common/time/time';
import {getRootUrl} from '@common/window';
import {getLogger} from '@compat/logging';
import {trySanitizeUrl} from '@compat/safevalues';
import {windowOpen} from '@compat/safevalues/dom';
import {CrossToolProtocol} from '@cross_tool/cross_tool_protocol';
import {TraceType} from '@trace_api/trace_type';

import {InfoBanner} from '@app/trace_loading/upload_traces_component';

import {Analytics} from '@logging/analytics';
import {ShareLinkBuilder} from './share_link_builder';

declare interface IframeAction {
  action: string;
}

@Component({
  selector: 'toolbar-component',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [
    CommonModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    MatMenuModule,
    MatCheckboxModule,
    MatDialogModule,
    FormsModule,
    ClipboardModule,
    MatDividerModule,
  ],
  templateUrl: './toolbar_component.ng.html',
  styleUrls: ['./toolbar_component.scss'],
})
export class ToolbarComponent {
  readonly isBeta = signal(/(staging|autopush)/.test(window.location.hostname));
  readonly showDataLoadedElements = input.required<boolean>();
  readonly connectionState = input.required<ExternalTraceConnectionState>();
  readonly allTracesAreDumps = input.required<boolean>();
  readonly isDarkModeOn = input.required<boolean>();

  readonly crossToolProtocol = input.required<CrossToolProtocol>();

  readonly currentTimestamp = input<Timestamp | undefined>(undefined);
  readonly activeTraceType = input<TraceType | undefined>(undefined);
  readonly traceSearchQueries = input<readonly string[]>([]);
  readonly bookmarks = input<readonly Timestamp[]>([]);

  readonly downloadProgress = input<number | undefined>();
  readonly traceParsingWarning = input<string | undefined>();

  readonly filename = model.required<string>();
  readonly isEditingFilename = signal(false);

  readonly shareLocation = signal<boolean>(true);
  readonly shareBookmarks = signal<boolean>(true);
  readonly shareSearchQueries = signal<boolean>(true);

  readonly downloadTracesButtonClick = output<void>();
  readonly refreshDumpsButtonClick = output<void>();
  readonly uploadNewButtonClick = output<void>();
  readonly toggleDarkMode = output<void>();
  readonly disconnectExternalProcessorClick = output<void>();
  readonly retryExternalProcessorClick = output<void>();
  readonly userGuideBtnClick = output<void>();

  private readonly pageTitle = inject(Title);
  private readonly dialog = inject(MatDialog);

  readonly ExternalTraceConnectionState = ExternalTraceConnectionState;

  constructor() {
    effect(
      () => {
        if (this.showDataLoadedElements()) {
          if (!this.isEditingFilename()) {
            this.pageTitle.setTitle(`Winscope | ${this.filename()}`);
          }
        } else {
          this.pageTitle.setTitle('Winscope');
          this.isEditingFilename.set(false);
        }
      },
      {allowSignalWrites: true},
    );
  }

  readonly logoUrl = computed(() => {
    const logoPath = this.isDarkModeOn()
      ? 'logo_dark_mode.svg'
      : 'logo_light_mode.svg';
    return getRootUrl() + logoPath;
  });

  readonly shareLinkBuilder = input.required<ShareLinkBuilder>();

  readonly canShareLink = computed(() =>
    this.shareLinkBuilder().canShareLink(),
  );

  readonly canShareLocation = computed(
    () => this.currentTimestamp() !== undefined,
  );
  readonly canShareBookmarks = computed(() => this.bookmarks().length > 0);
  readonly canShareQueries = computed(
    () => this.traceSearchQueries().length > 0,
  );
  readonly showShareOptionsContainer = computed(
    () =>
      this.canShareLocation() ||
      this.canShareBookmarks() ||
      this.canShareQueries(),
  );

  readonly generatedShareLink = computed(() => {
    const selectedOptions: string[] = [];
    if (this.shareLocation()) selectedOptions.push('location');
    if (this.shareBookmarks()) selectedOptions.push('bookmarks');
    if (this.shareSearchQueries()) selectedOptions.push('searchQueries');

    return this.shareLinkBuilder().buildShareLink(
      selectedOptions,
      this.currentTimestamp()?.getValueNs().toString(),
      this.activeTraceType(),
      [...this.traceSearchQueries()],
      this.bookmarks().map((bookmark) => bookmark.getValueNs().toString()),
    );
  });

  get showCrossToolSyncButton(): boolean {
    return this.crossToolProtocol().isAllowedTimestampSync();
  }

  get crossToolSyncTooltip(): string {
    const currStatus = this.crossToolProtocol().getAllowTimestampSync();
    return `Cross Tool Sync ${this.translateStatus(
      currStatus,
    )} (Click to turn ${this.translateStatus(!currStatus)})`;
  }

  get crossToolSyncButtonColor(): string {
    return this.crossToolProtocol().getAllowTimestampSync()
      ? 'primary'
      : 'accent';
  }

  onCrossToolSyncButtonClick() {
    this.crossToolProtocol().setAllowTimestampSync(
      !this.crossToolProtocol().getAllowTimestampSync(),
    );
    Analytics.Settings.logCrossToolSync(
      this.crossToolProtocol().getAllowTimestampSync(),
    );
  }

  trySubmitFilename() {
    if (!this.isFilenameValid()) {
      return;
    }
    this.isEditingFilename.set(false);
    this.pageTitle.setTitle(`Winscope | ${this.filename()}`);
  }

  isFilenameValid(): boolean {
    return /^[a-zA-Z0-9.\-_#]+$/.test(this.filename());
  }

  openShortcutsPanel() {
    this.dialog.open(ShortcutsComponent, {
      height: 'fit-content',
      maxWidth: '860px',
      panelClass: 'shortcuts-panel',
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
      'https://issuetracker.google.com/issues/new?component=909476',
    );
  }

  private translateStatus(status: boolean): string {
    return status ? 'ON' : 'OFF';
  }

  private goToLink(url: string) {
    windowOpen(window, trySanitizeUrl(url), '_blank');
  }
}

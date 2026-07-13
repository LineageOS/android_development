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

import {RemoteToolDownloadStart, RemoteToolFilesReceived} from '@cross_tool/remote_tool_events';
import {fetchRemoteTraces} from '@cross_tool/remote_trace_fetcher';
import {RemoteTraceUrl} from '@cross_tool/remote_trace_url';
import {RemoteTraceUrlResolver} from '@cross_tool/remote_trace_url_resolver';
import {UserWarning} from '@messaging/user_warning';
import {WinscopeEvent} from '@messaging/winscope_event';
import {EmitEvent, WinscopeEventEmitter} from '@messaging/winscope_event_emitter';
import {WinscopeEventListener} from '@messaging/winscope_event_listener';
import {UserNotifier} from '@services/user_notifier';
import {AppInitialized, AppLoadExternalTracesRequest} from '@ui/shared/events/app_events';
import {AppUrlParser} from '@url_parser/app_url_parser';

/**
 * Bootstrapper for loading remote traces into Winscope at startup.
 */
export class RemoteTraceBootstrapper implements WinscopeEventEmitter,
                                                WinscopeEventListener {
  private emitEvent: EmitEvent = () => Promise.resolve();

  constructor(
      private readonly startupResolvers: RemoteTraceUrlResolver[],
      private readonly externalTpResolvers: RemoteTraceUrlResolver[],
      private readonly fetchTracesStrategy:
          (traces: RemoteTraceUrl[]) => Promise<File[]> = fetchRemoteTraces,
  ) {}

  setEmitEvent(callback: EmitEvent) {
    this.emitEvent = callback;
  }

  async onWinscopeEvent(event: WinscopeEvent) {
    if (event instanceof AppInitialized) {
      await this.onAppInitialized();
    } else if (event instanceof AppLoadExternalTracesRequest) {
      await this.onAppLoadExternalTracesRequest();
    }
  }

  private async onAppLoadExternalTracesRequest() {
    const urlParser = new AppUrlParser(window.location.search);
    let started = false;
    const onProgress = (message: string) => {
      started = true;
      void this.emitEvent(new RemoteToolDownloadStart(message));
    };
    for (const resolver of this.externalTpResolvers) {
      const traces = await resolver.resolve(urlParser, onProgress);
      if (traces !== undefined) {
        await this.downloadAndEmitFiles(traces);
        return;
      }
    }
    if (started) {
      await this.emitFiles([]);
    }
  }

  private async onAppInitialized() {
    const urlParser = new AppUrlParser(window.location.search);

    if (urlParser.getTraceProcessorUrl()) {
      return;
    }

    let started = false;
    const onProgress = (message: string) => {
      started = true;
      void this.emitEvent(new RemoteToolDownloadStart(message));
    };

    for (const resolver of this.startupResolvers) {
      const traces = await resolver.resolve(urlParser, onProgress);
      if (traces !== undefined) {
        await this.downloadAndEmitFiles(traces);
        return;
      }
    }
    if (started) {
      await this.emitFiles([]);
    }
  }

  private async downloadAndEmitFiles(traces: RemoteTraceUrl[]) {
    if (traces.length === 0) {
      await this.emitFiles([]);
      return;
    }

    await this.emitEvent(new RemoteToolDownloadStart());
    const files = await this.fetchTracesStrategy(traces);

    const hasInvalidFile = traces.length !== files.length;
    if (hasInvalidFile) {
      UserNotifier
          .add(
              new UserWarning(
                  'failed to load remote trace',
                  `Failed to load some remote traces.`,
                  ),
              )
          .notify();
    }

    await this.emitFiles(files);
  }

  private async emitFiles(files: File[]) {
    await this.emitEvent(new RemoteToolFilesReceived(files));
  }
}

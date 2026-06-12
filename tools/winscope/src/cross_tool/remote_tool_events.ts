/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {Timestamp} from '@common/time/time';
import {WinscopeEvent} from '@messaging/winscope_event';

/**
 * Event that is emitted when the remote tool is waiting for files.
 */
export class RemoteToolWaitingForFiles implements WinscopeEvent {}

/**
 * Event that is emitted when the remote tool is initialized.
 */
export class RemoteToolInitialized implements WinscopeEvent {}

/**
 * A remote trace that is being downloaded by the remote tool.
 */
export interface RemoteTrace {
  url: string;
  name?: string;
}

/**
 * Event that is emitted when the remote tool starts downloading files.
 */
export class RemoteToolDownloadStart implements WinscopeEvent {
  constructor(readonly rTraces: RemoteTrace[] = []) {}
}

/**
 * Event that is emitted when the remote tool receives files.
 */
export class RemoteToolFilesReceived implements WinscopeEvent {
  constructor(
      readonly files: File[],
      readonly deferredTimestamp?: () => Timestamp | undefined,
  ) {}
}

/**
 * Event that is emitted when the remote tool receives a timestamp.
 */
export class RemoteToolTimestampReceived implements WinscopeEvent {
  constructor(readonly deferredTimestamp: () => Timestamp | undefined) {}
}

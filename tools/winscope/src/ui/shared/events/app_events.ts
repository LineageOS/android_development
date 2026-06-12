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

import {WinscopeEvent} from '@messaging/winscope_event';
import {AdbFiles} from '@trace_collection/adb_files';

/**
 * An event that is fired when the app is initialized.
 */
export class AppInitialized implements WinscopeEvent {}

/**
 * An event that is fired when the app files are collected.
 */
export class AppFilesCollected implements WinscopeEvent {
  constructor(readonly files: AdbFiles) {}
}

/**
 * An event that is fired when the app files are uploaded.
 */
export class AppFilesUploaded implements WinscopeEvent {
  constructor(readonly files: File[]) {}
}

/**
 * An event that is fired when the app is reset.
 */
export class AppResetRequest implements WinscopeEvent {}

/**
 * An event that is fired when the app trace view is requested.
 */
export class AppTraceViewRequest implements WinscopeEvent {
  constructor(
      readonly discardLegacyFiles = false,
      readonly loadExternalTraces = false,
  ) {}
}

/**
 * An event that is fired when the app trace view is handled.
 */
export class AppTraceViewRequestHandled implements WinscopeEvent {}

/**
 * An event that is fired when the app refresh dumps request is received.
 */
export class AppRefreshDumpsRequest implements WinscopeEvent {}

/**
 * An event that is fired when the app load external traces request is received.
 */
export class AppLoadExternalTracesRequest implements WinscopeEvent {}

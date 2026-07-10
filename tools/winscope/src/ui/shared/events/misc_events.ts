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
import {TraceType} from '@trace_api/trace_type';

/**
 * An event that is fired when the dark mode is toggled.
 */
export class DarkModeToggled implements WinscopeEvent {
  constructor(readonly isDarkMode: boolean) {}
}

/**
 * An event that is fired when no trace targets are selected.
 */
export class NoTraceTargetsSelectedEvent implements WinscopeEvent {}

/**
 * An event that is fired when a filter preset is saved.
 */
export class FilterPresetSaveRequest implements WinscopeEvent {
  constructor(
      readonly name: string,
      readonly traceType: TraceType,
  ) {}
}

/**
 * An event that is fired when a filter preset is applied.
 */
export class FilterPresetApplyRequest implements WinscopeEvent {
  constructor(
      readonly name: string,
      readonly traceType: TraceType,
  ) {}
}

/**
 * An event that is fired when a bugreport file is selected.
 */
export class BugreportFileSelected implements WinscopeEvent {
  constructor(readonly filename: string|undefined) {}
}

/**
 * An event that is fired when a bugreport file selection is requested.
 */
export class BugreportFileSelectionRequest implements WinscopeEvent {
  constructor(readonly filenames: string[]) {}
}

/**
 * An event that is fired when the active search queries are updated.
 */
export class ActiveSearchQueriesUpdate implements WinscopeEvent {
  constructor(readonly queries: string[]) {}
}

/**
 * An event that is fired when the bookmarks are changed.
 */
export class BookmarksChanged implements WinscopeEvent {
  constructor(readonly bookmarks: Timestamp[]) {}
}

/**
 * An event that is fired when the export to CSV is requested.
 */
export class ExportToCsvRequest implements WinscopeEvent {
  constructor(readonly traceType: TraceType) {}
}

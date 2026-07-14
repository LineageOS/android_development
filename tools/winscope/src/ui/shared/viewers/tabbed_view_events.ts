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

import {assertTrue} from '@common/assert';
import {WinscopeEvent} from '@messaging/winscope_event';
import {Trace} from '@trace_api/trace';
import {TraceEntryMetadata} from '@trace_api/trace_events';

import {Viewer, ViewType} from './viewer';

/**
 * An event that is fired when the tabbed view is switched.
 */
export class TabbedViewSwitched implements WinscopeEvent {
  constructor(
    readonly newFocusedView: Viewer,
    readonly metadata?: TraceEntryMetadata,
  ) {
    assertTrue(
      newFocusedView.getViewType() === ViewType.TRACE_TAB ||
        newFocusedView.getViewType() === ViewType.GLOBAL_SEARCH,
    );
  }
}

/**
 * An event that is fired when a tabbed view is requested to be switched.
 */
export class TabbedViewSwitchRequest implements WinscopeEvent {
  constructor(
    readonly newActiveTrace: Trace<unknown>,
    readonly metadata?: TraceEntryMetadata,
  ) {}
}

/**
 * An event that is fired when the global view is switched.
 */
export class GlobalTabSwitchRequest implements WinscopeEvent {
  constructor(readonly metadata?: TraceEntryMetadata) {}
}

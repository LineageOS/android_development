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

import {WinscopeEvent} from '@messaging/winscope_event';
import {TraceType} from '@trace_api/trace_type';

import {PlaybackState} from './playback_state';

/**
 * A request to change the playback state.
 */
export class PlaybackStateChangeRequest implements WinscopeEvent {
  constructor(
      readonly traceType: TraceType,
      readonly state: PlaybackState,
      readonly currentTraceIndex?: number,
  ) {}
}

/**
 * A handled playback state change.
 */
export class PlaybackStateChangeHandled implements WinscopeEvent {
  constructor(
      readonly stateToReflect: PlaybackState,
      readonly traceType?: TraceType,
  ) {
    this.stateToReflect = stateToReflect;
    this.traceType = traceType;
  }
}

/**
 * A request to change the playback speed.
 */
export class PlaybackSpeedChange implements WinscopeEvent {
  constructor(
      readonly traceType: TraceType,
      readonly speedValue: number,
  ) {}
}

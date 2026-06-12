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

import {UserWarning} from '@messaging/user_warning';

/**
 * A warning for when browser constraints cause WebCodecs stalls.
 */
export function makeWarningVideoFrameCacheStall() {
  return new UserWarning(
      'video frame cache stall',
      `Failed to fully load screen recording due to browser constraints.\nIf using Chrome, try disabling chrome://flags/#disable-accelerated-video-decode and reloading Winscope.`,
  );
}

/**
 * A warning for when the video frame cache worker encounters an error.
 */
export function makeWarningVideoFrameCacheWorkerError(msg: string|undefined) {
  return new UserWarning(
      'video frame cache worker error',
      `Error in loading screen recording${msg ? `: ${msg}` : '.'}`,
  );
}

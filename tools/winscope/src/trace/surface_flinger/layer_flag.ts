/*
 * Copyright (C) 2023 The Android Open Source Project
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

/**
 * Represents the flags associated with a SurfaceFlinger layer.
 *
 * These flags are used to define various properties and behaviors of a layer,
 * such as visibility, opacity, security, and how it interacts with screenshots
 * and display composition.
 *
 * Keep sync with frameworks/native/libs/gui/include/gui/LayerState.h
 */
export enum LayerFlag {
  HIDDEN = 0x01,
  OPAQUE = 0x02,
  SKIP_SCREENSHOT = 0x40,
  SECURE = 0x80,
  ENABLE_BACKPRESSURE = 0x100,
  DISPLAY_DECORATION = 0x200,
  IGNORE_DESTINATION_FRAME = 0x400,
  LAYER_IS_REFRESH_RATE_INDICATOR = 0x800,
  CAN_OCCLUDE_PRESENTATION = 0x1000,
  RECOVERABLE_FROM_BUFFER_STUFFING = 0x2000,
  ROUNDED_CORNER_OPT_DISABLED = 0x4000,
  WOULD_BE_OPAQUE_IF_NOT_FOR_CLIENT_ROUNDED_CORNERS = 0x8000,
}

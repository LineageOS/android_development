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
 * Represents the flags associated with a "LAYER_ADDED" transaction.
 *
 * Keep sync with
 * frameworks/native/libs/gui/aidl/android/gui/ISurfaceComposerClient.aidl
 */
export enum SurfaceComposerClientFlag {
  HIDDEN = 0x00000004,
  DESTROY_BACKBUFFER = 0x00000020,
  SKIP_SCREENSHOT = 0x00000040,
  SECURE = 0x00000080,
  NON_PREMULTIPLIED = 0x00000100,
  OPAQUE = 0x00000400,
  PROTECTED_BY_APP = 0x00000800,
  PROTECTED_BY_DRM = 0x00001000,
  CURSOR_WINDOW = 0x00002000,
  NO_COLOR_FILL = 0x00004000,
  NOT_ADD_TO_ROOT = 0x00008000,
  FX_SURFACE_BUFFER_QUEUE = 0x00000000,
  FX_SURFACE_EFFECT = 0x00020000,
  FX_SURFACE_BUFFER_STATE = 0x00040000,
  FX_SURFACE_CONTAINER = 0x00080000,
  FX_SURFACE_MASK = 0x000f0000,
}

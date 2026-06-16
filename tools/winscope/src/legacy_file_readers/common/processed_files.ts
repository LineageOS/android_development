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

import {FileReader} from '@trace_api/file_reader';
import {TraceFile} from '@trace_api/trace_file';

/**
 * The result of processing a list of trace files.
 *
 * @template T The type of the file readers.
 */
export interface ProcessedFiles<T extends FileReader> {
  supportedFiles: T[];
  unsupportedFiles: TraceFile[];
}

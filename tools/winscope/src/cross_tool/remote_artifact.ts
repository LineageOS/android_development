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

import {ExternalArtifactSource} from '@compat/external_artifact';
import {TraceType} from '@trace_api/trace_type';

/** An identifier for a remote artifact. */
export declare interface ArtifactIdentifier {
  name: string;
  source?: ExternalArtifactSource;
  invocationId?: string;  // For legacy compatibility
}

/** The request data to be encoded in the URL as a base64 string. */
export declare interface RequestData {
  artifacts: Array<ArtifactIdentifier>;
  openedWithArtifacts?: boolean;
  testMode?: boolean;
  origin?: string;  // For tracking the origin of the request.
  useBetaWinscope?: boolean;
  searchQueries?: string[];
  timestamp?: string;
  traceType?: TraceType;
  bookmarks?: string[];
  testFailureInfo?: {stackTrace: string};
}

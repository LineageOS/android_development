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

import {NOT_IMPLEMENTED_ERROR} from "@common/errors";
import {
  RemoteArtifactSource,
} from './remote_artifact';

/**
 * Error thrown when fetching an artifact. Exposes error
 * status to handle some errors by informing the user in the UI.
 */
export class FetchError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'FetchError';
  }
}

/**
 * Fetches an artifact from IssueTracker.
 */
export class IssueTrackerArtifactFetcher {
  async resolve(
    issueId: string,
    attachmentId: string,
    forceInteractive = false,
  ): Promise<{url: string; name: string}> {
    throw NOT_IMPLEMENTED_ERROR;
  }
}

/**
 * Fetches a remote artifact.
 */
export class RemoteArtifactFetcher {
  async resolveArtifactUrl(
    name: string,
    source?: RemoteArtifactSource,
    invocationId?: string,
  ): Promise<{url: string; name: string}> {
    throw NOT_IMPLEMENTED_ERROR;
  }
}

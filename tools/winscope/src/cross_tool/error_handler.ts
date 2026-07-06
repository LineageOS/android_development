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

import {FetchError} from '@compat/remote_artifact_fetcher';
import {UserWarning} from '@messaging/user_warning';
import {UserNotifier} from '@services/user_notifier';

export enum ErrorStatus {
  UNAUTHORIZED = 401,
  FORBIDDEN = 403,
}

/**
 * Handles remote trace/artifact fetch errors and notifies user with warnings.
 */
export function handleRemoteArtifactFetchError(
    e: unknown,
    issueId?: string,
    attachmentIds?: string[],
) {
  const isForbidden = e instanceof FetchError &&
      (e.status === ErrorStatus.FORBIDDEN ||
       e.status === ErrorStatus.UNAUTHORIZED);
  if (isForbidden) {
    handleForbiddenError(issueId, attachmentIds);
    return;
  }

  const msg = (e instanceof Error ? e.message : String(e)).toLowerCase();
  const isAuthCancelled = msg.includes('popup_closed') ||
      msg.includes('user_cancelled') || msg.includes('access_denied');
  if (isAuthCancelled) {
    UserNotifier
        .add(new UserWarning(
            'authentication failed',
            'Authentication failed: Login popup was closed or cancelled. Please refresh the page and sign in when prompted to load remote traces.'))
        .notify();
    return;
  }
}

function handleForbiddenError(issueId?: string, attachmentIds?: string[]) {
  const issueLink = issueId ?
      `<a href="https://issuetracker.google.com/issues/${
          issueId}" target="_blank">issue</a>` :
      'issue';

  let attachmentsLink = 'attachment';
  if (issueId && attachmentIds && attachmentIds.length > 0) {
    if (attachmentIds.length === 1) {
      attachmentsLink = `<a href="https://issuetracker.google.com/issues/${
          issueId}/attachments/${
          attachmentIds[0]}" target="_blank">attachment</a>`;
    } else {
      attachmentsLink = `<a href="https://issuetracker.google.com/issues/${
          issueId}" target="_blank">attachments</a>`;
    }
  }

  UserNotifier
      .add(new UserWarning(
          'restricted issue',
          `Permission denied: You may be trying to access a restricted ${
              issueLink} or ${
              attachmentsLink} that your account does not have permission to view. Please request access to the bug.`,
          ))
      .notify();
}

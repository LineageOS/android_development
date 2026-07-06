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
import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {ErrorStatus, handleRemoteArtifactFetchError} from './error_handler';

describe('handleRemoteArtifactFetchError', () => {
  let userNotifierChecker: UserNotifierChecker;

  beforeEach(() => {
    userNotifierChecker = new UserNotifierChecker();
  });

  afterEach(() => {
    userNotifierChecker.expectNone();
  });

  it('notifies user warning when permission denied error occurs (403)', () => {
    handleRemoteArtifactFetchError(
        new FetchError(ErrorStatus.FORBIDDEN, '403 Forbidden'));
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted issue',
          'Permission denied: You may be trying to access a restricted issue or attachment that your account does not have permission to view. Please request access to the bug.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies user warning when unauthorized error occurs (401)', () => {
    handleRemoteArtifactFetchError(
        new FetchError(ErrorStatus.UNAUTHORIZED, '401 Unauthorized'));
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted issue',
          'Permission denied: You may be trying to access a restricted issue or attachment that your account does not have permission to view. Please request access to the bug.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies warning with issue link when issueId is provided', () => {
    handleRemoteArtifactFetchError(
        new FetchError(ErrorStatus.FORBIDDEN, '403 Forbidden'),
        '12345',
    );
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted issue',
          'Permission denied: You may be trying to access a restricted <a href="https://issuetracker.google.com/issues/12345" target="_blank">issue</a> or attachment that your account does not have permission to view. Please request access to the bug.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies warning with issue and single attachment links when provided', () => {
    handleRemoteArtifactFetchError(
        new FetchError(ErrorStatus.FORBIDDEN, '403 Forbidden'),
        '12345',
        ['789'],
    );
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted issue',
          'Permission denied: You may be trying to access a restricted <a href="https://issuetracker.google.com/issues/12345" target="_blank">issue</a> or <a href="https://issuetracker.google.com/issues/12345/attachments/789" target="_blank">attachment</a> that your account does not have permission to view. Please request access to the bug.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies warning with issue and multiple attachments links when provided', () => {
    handleRemoteArtifactFetchError(
        new FetchError(ErrorStatus.FORBIDDEN, '403 Forbidden'),
        '12345',
        ['789', '101'],
    );
    userNotifierChecker.expectNotified([
      new UserWarning(
          'restricted issue',
          'Permission denied: You may be trying to access a restricted <a href="https://issuetracker.google.com/issues/12345" target="_blank">issue</a> or <a href="https://issuetracker.google.com/issues/12345" target="_blank">attachments</a> that your account does not have permission to view. Please request access to the bug.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies user warning when auth is cancelled (popup closed)', () => {
    handleRemoteArtifactFetchError(new Error('popup_closed'));
    userNotifierChecker.expectNotified([
      new UserWarning(
          'authentication failed',
          'Authentication failed: Login popup was closed or cancelled. Please refresh the page and sign in when prompted to load remote traces.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies user warning when auth is cancelled (user cancelled)', () => {
    handleRemoteArtifactFetchError(new Error('user_cancelled'));
    userNotifierChecker.expectNotified([
      new UserWarning(
          'authentication failed',
          'Authentication failed: Login popup was closed or cancelled. Please refresh the page and sign in when prompted to load remote traces.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('notifies user warning when auth is cancelled (access denied)', () => {
    handleRemoteArtifactFetchError(new Error('access_denied'));
    userNotifierChecker.expectNotified([
      new UserWarning(
          'authentication failed',
          'Authentication failed: Login popup was closed or cancelled. Please refresh the page and sign in when prompted to load remote traces.',
      ),
    ]);
    userNotifierChecker.reset();
  });

  it('does not notify user warning on other errors', () => {
    handleRemoteArtifactFetchError(new Error('some generic error'));
    userNotifierChecker.expectNone();
  });
});

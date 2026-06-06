/*
 * Copyright (C) 2024 The Android Open Source Project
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

import {ErrorHandler, Injectable} from '@angular/core';
import {getLogger, Logger} from '@compat/logging';
import {Analytics} from '@logging/analytics';

/**
 * A global error handler for the application.
 *
 * NOTE: This handler is not triggered for errors that occur within the context of a promise.
 *       Such errors must be handled via a dedicated `.catch(...)` block.
 */
@Injectable({
  providedIn: 'root',
})
export class GlobalErrorHandler implements ErrorHandler {
  private readonly logger: Logger = getLogger('GlobalErrorHandler');

  handleError(error: Error) {
    Analytics.Error.logGlobalException(error.message);
    this.logger.error(error.message, error);
  }
}

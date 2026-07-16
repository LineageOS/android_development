/*
 * Copyright 2024 Google LLC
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

export interface AppError {
    statusCode?: number,
    message: string,
    displayDuration?: number
}

/**
 * Normalizes any caught error value (strings, standard Errors, custom objects)
 * into a structured AppError instance.
 */
export function toAppError(err: unknown): AppError {
  let message = 'Unknown error';
  let statusCode = 500;
  let displayDuration: number | undefined = undefined;

  if (err != null) {
    if (typeof err === 'string') {
      message = err;
    } else if (err instanceof Error) {
      message = err.message;
    } else if (typeof err === 'object') {
      const obj = err as Record<string, unknown>;
      if (typeof obj['message'] === 'string') {
        message = obj['message'];
      } else {
        try {
          message = JSON.stringify(err);
        } catch {
          message = String(err);
        }
      }
      if (typeof obj['statusCode'] === 'number') {
        statusCode = obj['statusCode'];
      } else if (typeof obj['status'] === 'number') {
        statusCode = obj['status'];
      }
      if (typeof obj['displayDuration'] === 'number') {
        displayDuration = obj['displayDuration'];
      }
    } else {
      message = String(err);
    }
  }

  return { message, statusCode, displayDuration };
}

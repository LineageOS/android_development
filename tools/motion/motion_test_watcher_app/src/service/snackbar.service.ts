/*
 * Copyright 2026 Google LLC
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

import { Injectable, inject } from '@angular/core';
import { MatSnackBar, MatSnackBarConfig } from '@angular/material/snack-bar';
import { SnackbarComponent, SnackbarData } from '../app/shared/components/snackbar/snackbar.component';

/** Shared snackbar placement configuration to avoid duplication. */
const DEFAULT_SNACKBAR_CONFIG: MatSnackBarConfig = {
  horizontalPosition: 'right',
  verticalPosition: 'bottom'
};

/**
 * Centralized service for displaying modern snackbars with progress bars.
 */
@Injectable({ providedIn: 'root' })
export class SnackbarService {
  private readonly snackBar = inject(MatSnackBar);

  /** Shows a success snackbar. */
  showSuccess(message: string, duration = 3000): void {
    this.show(message, 'success', duration);
  }

  /** Shows an error snackbar. */
  showError(message: string, duration = 5000): void {
    this.show(message, 'error', duration);
  }

  /** Helper to display snackbars and minimize duplication. */
  private show(message: string, type: 'success' | 'error', duration: number): void {
    this.snackBar.openFromComponent(SnackbarComponent, {
      ...DEFAULT_SNACKBAR_CONFIG,
      duration,
      data: { message, type, duration } satisfies SnackbarData
    });
  }
}

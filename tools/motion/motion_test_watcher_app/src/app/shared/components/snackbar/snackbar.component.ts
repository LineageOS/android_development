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

import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';

export interface SnackbarData {
  message: string;
  type: 'success' | 'error';
  duration: number;
}

@Component({
  selector: 'app-snackbar',
  standalone: true,
  imports: [MatIconModule, MatButtonModule],
  template: `
    <div class="flex items-center justify-between gap-6 py-2 px-4 relative min-w-[320px]">
      <div class="flex items-center gap-4">
        <mat-icon [class]="data.type === 'success' ? 'text-green-600' : 'text-red-600'" class="!w-6 !h-6 flex items-center justify-center !overflow-visible">
          {{ data.type === 'success' ? 'check_circle' : 'error' }}
        </mat-icon>
        <span class="text-sm font-medium text-gray-700 leading-tight">{{ data.message }}</span>
      </div>

      <button mat-icon-button (click)="dismiss()" aria-label="Close" class="!w-8 !h-8 !flex !items-center !justify-center text-gray-400 hover:text-gray-600">
        <mat-icon class="!text-lg">close</mat-icon>
      </button>

      <!-- Progress Bar Container -->
      <div class="absolute bottom-0 left-0 w-full h-[3px] overflow-hidden rounded-b-md">
        <div class="h-full bg-current opacity-40 transition-[width] ease-linear"
             [class]="data.type === 'success' ? 'text-green-600' : 'text-red-600'"
             [style.width.%]="progress"
             [style.transition-duration.ms]="data.duration">
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
    }
  `]
})
export class SnackbarComponent implements OnInit, OnDestroy {
  public progress = 100;
  private animationFrameId?: number;

  readonly data: SnackbarData = inject(MAT_SNACK_BAR_DATA);
  private readonly snackBarRef = inject(MatSnackBarRef<SnackbarComponent>);

  ngOnInit() {
    // Wait for the next animation frame to ensure the initial 100% width
    // is rendered before triggering the smooth transition to 0%.
    this.animationFrameId = requestAnimationFrame(() => {
      this.progress = 0;
    });
  }

  ngOnDestroy() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
    }
  }

  dismiss() {
    this.snackBarRef.dismiss();
  }
}

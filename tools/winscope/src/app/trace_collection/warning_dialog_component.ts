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
import {CommonModule} from '@angular/common';
import {Component, inject, signal} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MAT_DIALOG_DATA, MatDialogModule} from '@angular/material/dialog';

/**
 * A component for displaying a warning dialog.
 */
@Component({
  selector: 'warning-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatCheckboxModule, MatButtonModule],
  templateUrl: './warning_dialog_component.ng.html',
  styleUrls: ['warning_dialog_component.scss'],
})
export class WarningDialogComponent {
  readonly selectedOptions = signal<string[]>([]);

  data: WarningDialogData = inject(MAT_DIALOG_DATA);

  updateSelectedOptions(clickedOption: string) {
    this.selectedOptions.update((options) => {
      if (!options.includes(clickedOption)) {
        if (this.data.singleSelection) {
          return [clickedOption];
        } else {
          return [...options, clickedOption];
        }
      } else {
        return options.filter((opt) => opt !== clickedOption);
      }
    });
  }

  getDialogResult(closeActionText?: string): WarningDialogResult {
    return {closeActionText, selectedOptions: this.selectedOptions()};
  }
}

/**
 * Data for the warning dialog.
 */
export interface WarningDialogData {
  message: string | undefined;
  actions: string[] | undefined;
  options: string[] | undefined;
  closeText: string;
  singleSelection?: boolean;
}

/**
 * Result of the warning dialog.
 */
export interface WarningDialogResult {
  closeActionText: string | undefined;
  selectedOptions: string[];
}

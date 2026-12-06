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

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';
import {Chip} from '@ui/shared/user_input/chip';

type LogCallback = (key: string, state: boolean, name: string) => void;

@Component({
  selector: 'user-option',
  standalone: true,
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './user_option_component.ng.html',
  styleUrls: ['user_option_component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserOptionComponent {
  readonly name = input.required<string>();
  readonly enabled = model.required<boolean>();
  readonly tooltip = input<string>();
  readonly isUnavailable = input<boolean>(false);
  readonly chip = input<Chip>();
  readonly icon = input<string>();

  readonly traceType = input<TraceType>();
  readonly logCallback = input<LogCallback>(() => {});

  buttonColor = computed(() => (this.enabled() ? 'primary' : undefined));

  onUserOptionChange() {
    const traceType = this.traceType();
    const callback = this.logCallback();
    const newState = !this.enabled();

    callback(
      this.name(),
      newState,
      traceType ? TRACE_INFO[traceType].name : 'unknown',
    );

    this.enabled.set(newState);
  }
}

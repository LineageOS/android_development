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

import {ChangeDetectionStrategy, Component, computed, input, model,} from '@angular/core';
import {TraceType} from '@trace_api/trace_type';
import {UserOptions} from '@ui/shared/user_input/user_options';

import {UserOptionComponent} from './user_option_component';

type LogCallback = (key: string, state: boolean, name: string) => void;

@Component({
  selector: 'user-options',
  standalone: true,
  imports: [UserOptionComponent],
  templateUrl: './user_options_component.ng.html',
  styleUrls: ['user_options_component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UserOptionsComponent {
  readonly userOptions = model.required<UserOptions>();
  readonly traceType = input<TraceType>();
  readonly logCallback = input<LogCallback>(() => {});

  optionsList = computed(() => {
    const opts = this.userOptions();
    return Object.keys(opts).map((key) => ({
                                   key,
                                   ...opts[key],
                                 }));
  });

  onOptionChange(key: string, enabled: boolean) {
    this.userOptions.update((opts) => ({
                              ...opts,
                              [key]: {
                                ...opts[key],
                                enabled,
                              },
                            }));
  }
}

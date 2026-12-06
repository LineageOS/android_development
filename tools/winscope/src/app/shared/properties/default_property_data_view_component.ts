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
import {Component, computed, input} from '@angular/core';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {DiffType} from '@ui/shared/tree/diff_type';

@Component({
  selector: 'default-property-data-view',
  standalone: true,
  templateUrl: './default_property_data_view_component.ng.html',
  styleUrls: ['./default_property_data_view_component.scss'],
})
export class DefaultPropertyDataViewComponent {
  readonly node = input.required<UiPropertyTreeNode>();

  readonly valueClass = computed<string | undefined>(() => {
    const property = this.node().formattedValue();
    if (property === 'null') {
      return property;
    }
    if (property === 'true') {
      return property;
    }
    if (property === 'false') {
      return property;
    }
    if (!isNaN(Number(property))) {
      return 'number';
    }
    return undefined;
  });

  readonly isModified = computed<boolean>(() => {
    return this.node().getDiff() === DiffType.MODIFIED;
  });
}

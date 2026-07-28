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

import {Component, computed, input, output} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {Timestamp} from '@common/time/time';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TimestampClickDetail} from '@ui/shared/viewers/viewer_event_details';

import {assertDefined} from '@common/assert';
import {DefaultPropertyDataViewComponent} from './default_property_data_view_component';
import {DiffDataViewComponent} from './diff_data_view_component';
import {LinkDataViewComponent} from './link_data_view_component';

@Component({
  selector: 'property-tree-node-data-view',
  standalone: true,
  imports: [
    MatButtonModule,
    DefaultPropertyDataViewComponent,
    DiffDataViewComponent,
    LinkDataViewComponent,
  ],
  templateUrl: './property_tree_node_data_view_component.ng.html',
  styleUrls: ['property_tree_node_data_view_component.scss'],
})
export class PropertyTreeNodeDataViewComponent {
  readonly node = input.required<UiPropertyTreeNode>();

  readonly timestampClick = output<TimestampClickDetail>();
  readonly propagatePropertyClick = output<UiPropertyTreeNode>();

  readonly isTimestamp = computed<boolean>(() => {
    return this.node().getValue() instanceof Timestamp;
  });

  readonly isLink = computed<boolean>(() => {
    return this.isTimestamp() || this.node().canPropagate();
  });

  readonly timeClass = computed<string | null>(() => {
    if (this.isTimestamp()) {
      return 'time';
    }
    return null;
  });

  readonly key = computed<string>(() => {
    const node = this.node();
    if (!node.formattedValue()) {
      return node.getDisplayName();
    }
    return node.getDisplayName() + ': ';
  });

  onLinkClicked(node: UiPropertyTreeNode) {
    if (this.isTimestamp()) {
      const timestamp = assertDefined(node.getValue<Timestamp>());
      this.timestampClick.emit(new TimestampClickDetail(undefined, timestamp));
    } else {
      this.propagatePropertyClick.emit(node);
    }
  }
}

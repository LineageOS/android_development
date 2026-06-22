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
import {Component, input, output} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {assertDefined} from '@common/assert';
import {Timestamp} from '@common/time/time';
import {UiPropertyTreeNode} from '@ui/shared/properties/ui_property_tree_node';
import {TimestampClickDetail} from '@ui/shared/viewers/viewer_event_details';

@Component({
  selector: 'timestamp-data-view',
  standalone: true,
  imports: [MatButtonModule],
  templateUrl: './timestamp_data_view_component.ng.html',
  styleUrls: ['./timestamp_data_view_component.scss'],
})
export class TimestampDataViewComponent {
  readonly node = input.required<UiPropertyTreeNode>();
  readonly timestampClick = output<TimestampClickDetail>();

  onTimestampClicked() {
    const timestamp: Timestamp = assertDefined(
        this.node().getValue<Timestamp>(),
    );
    this.timestampClick.emit(new TimestampClickDetail(undefined, timestamp));
  }
}

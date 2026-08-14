/*
 * Copyright (C) 2022 The Android Open Source Project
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

import {ChangeDetectionStrategy, Component} from '@angular/core';
import {CollapsedSectionsComponent} from '@app/shared/collapsible_sections/collapsed_sections_component';
import {CollapsibleSectionType} from '@app/shared/collapsible_sections/collapsible_section_type';
import {CollapsibleSections} from '@app/shared/collapsible_sections/collapsible_sections';
import {LogComponent} from '@app/shared/log_view/log_component';
import {LogViewerComponent} from '@app/shared/log_view/log_viewer_component';
import {PropertiesComponent} from '@app/shared/properties/properties_component';
import {ResizerComponent} from '@app/shared/resizer/resizer_component';
import {UiData} from '@ui/transactions/ui_data';

import {TransactionsHeightPredictor} from './transactions_height_predictor';

/**
 * Component for the Transactions viewer.
 */
@Component({
  selector: 'viewer-transactions',
  standalone: true,
  imports: [
    CollapsedSectionsComponent,
    LogComponent,
    PropertiesComponent,
    ResizerComponent,
  ],
  templateUrl: './viewer_transactions_component.ng.html',
  styleUrls: ['./viewer_transactions_component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class ViewerTransactionsComponent extends LogViewerComponent<UiData> {
  propertiesTitle = 'PROPERTIES - PROTO DUMP';
  sections = new CollapsibleSections([
    {
      type: CollapsibleSectionType.PROPERTIES,
      label: this.propertiesTitle,
      isCollapsed: false,
    },
  ]);

  heightPredictor = new TransactionsHeightPredictor(
    this.elementRef,
    (index: number) => this.inputData()?.entries[index],
  );
}

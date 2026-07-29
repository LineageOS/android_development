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

import {Component, computed, input, model, output, ViewEncapsulation} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {MatButtonModule} from '@angular/material/button';
import {MatRippleModule} from '@angular/material/core';
import {MatFormFieldModule} from '@angular/material/form-field';
import {MatIconModule} from '@angular/material/icon';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {Trace} from '@trace_api/trace';
import {TRACE_INFO} from '@trace_api/trace_info';
import {compareByDisplayOrder, TraceType} from '@trace_api/trace_type';
import {TimelineData} from '@ui/timeline/timeline_data';

@Component({
  selector: 'trace-selector',
  standalone: true,
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatRippleModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './trace_selector_component.ng.html',
  styleUrls: ['./trace_selector_component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class TraceSelectorComponent {
  readonly timelineData = input.required<TimelineData>();
  readonly sortedTraces = input.required<Array<Trace<unknown>>>();
  readonly selectedTraces = model.required<Array<Trace<unknown>>>();


  TRACE_INFO = TRACE_INFO;

  readonly getSelectedTracesToShow = computed<Array<Trace<unknown>>>(() => {
    const sortedSelectedTraces = this.selectedTraces()
      .slice()
      .sort((a, b) => compareByDisplayOrder(a.type, b.type));
    return sortedSelectedTraces.length > 8
      ? sortedSelectedTraces.slice(0, 7)
      : sortedSelectedTraces.slice(0, 8);
  });

  isOptionDisabled(trace: Trace<unknown>) {
    const timelineData = this.timelineData();
    return (
      !timelineData.hasTrace(trace) || timelineData.getActiveTrace() === trace
    );
  }

  getTitle(trace: Trace<unknown>): string {
    if (
      trace.type === TraceType.VIEW_CAPTURE ||
      trace.type === TraceType.SEARCH
    ) {
      return TRACE_INFO[trace.type].name + ' ' + trace.getDescriptors()[0];
    }
    return TRACE_INFO[trace.type].name + (trace.isDump() ? ' Dump' : '');
  }

  getTraceTooltip(trace: Trace<unknown>): string {
    let tooltip = TRACE_INFO[trace.type].name;
    if (trace.type === TraceType.SCREEN_RECORDING) {
      tooltip += ' ' + trace.getDescriptors()[0].split('.')[0];
    }
    if (trace.type === TraceType.VIEW_CAPTURE) {
      tooltip += ' ' + trace.getDescriptors()[0];
    }
    if (trace.type === TraceType.SEARCH) {
      tooltip += ' ' + trace.getDescriptors()[0];
    }
    return tooltip;
  }

  compareTraces(t1: Trace<unknown>, t2: Trace<unknown>): boolean {
    return t1?.type === t2?.type;
  }
}


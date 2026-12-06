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

import {CommonModule} from '@angular/common';
import {
  Component,
  computed,
  effect,
  input,
  OnInit,
  output,
  signal,
} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {AngularViewer} from '@app/shared/angular_viewer';
import {Store} from '@common/store/store';
import {USER_GUIDE_STEPS_JSON} from '@compat/user_guide';
import {TraceType} from '@trace_api/trace_type';

declare interface RawStep {
  title: string;
  content: string;
  targetSelector?: string;
  position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
  traceType?: string;
  category: string;
}

declare interface Step {
  title: string;
  content: string;
  targetSelector?: string;
  position?: 'top' | 'bottom' | 'left' | 'right' | 'center';
  traceType?: TraceType;
  category: string;
}

export interface HighlightStyle {
  top?: string;
  left?: string;
  width?: string;
  height?: string;
  position?: string;
  border?: string;
  boxShadow?: string;
  zIndex?: number;
  pointerEvents?: string;
  borderRadius?: string;
  transition?: string;
}

@Component({
  selector: 'user-guide',
  standalone: true,
  imports: [CommonModule, MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './user_guide_component.ng.html',
  styleUrls: ['./user_guide_component.scss'],
  host: {
    '(window:resize)': 'onWindowResize()',
  },
})
export class UserGuideComponent implements OnInit {
  static STORE_KEY_PREFIX = 'guide-viewed-';
  static STORE_KEY_LAST_INDEX = 'guide-last-step-index';
  static STORE_KEY_REPEAT_USER = 'guide-repeat-user';

  readonly store = input.required<Store>();
  readonly closed = output<void>();
  readonly stepChanged = output<TraceType | undefined>();
  readonly viewers = input<readonly AngularViewer[]>([]);

  readonly currentStepIndex = signal(0);
  readonly highlightStyle = signal<HighlightStyle>({});

  readonly steps = computed<Step[]>(() => {
    const loadedTypes = this.getLoadedTraceTypes();

    const resolvedSteps: Step[] = [];

    for (const rawStep of USER_GUIDE_STEPS_JSON as RawStep[]) {
      const category = rawStep.category;

      if (
        category === 'surface_flinger' &&
        !loadedTypes.includes(TraceType.SURFACE_FLINGER)
      ) {
        continue;
      }
      if (
        category === 'input' &&
        !loadedTypes.includes(TraceType.INPUT_EVENT_MERGED) &&
        !loadedTypes.includes(TraceType.INPUT_KEY_EVENT) &&
        !loadedTypes.includes(TraceType.INPUT_MOTION_EVENT)
      ) {
        continue;
      }
      if (
        category === 'protolog' &&
        !loadedTypes.includes(TraceType.PROTO_LOG)
      ) {
        continue;
      }
      if (
        category === 'view_capture' &&
        !loadedTypes.includes(TraceType.VIEW_CAPTURE)
      ) {
        continue;
      }

      if (category === 'search' && !loadedTypes.includes(TraceType.SEARCH)) {
        continue;
      }

      let stepTraceType: TraceType | undefined;
      if (rawStep.traceType) {
        stepTraceType = this.resolveTraceType(rawStep.traceType);
      }

      const step: Step = {
        title: rawStep.title,
        content: rawStep.content,
        targetSelector: rawStep.targetSelector,
        position: rawStep.position as
          | 'top'
          | 'bottom'
          | 'left'
          | 'right'
          | 'center',
        traceType: stepTraceType,
        category,
      };
      resolvedSteps.push(step);
    }

    return resolvedSteps;
  });

  readonly currentStep = computed(() => this.steps()[this.currentStepIndex()]);
  readonly isLastStep = computed(
    () => this.currentStepIndex() === this.steps().length - 1,
  );
  readonly isFirstStep = computed(() => this.currentStepIndex() === 0);

  constructor() {
    effect(() => {
      this.store().add(UserGuideComponent.STORE_KEY_REPEAT_USER, 'true');
    });

    effect(() => {
      const step = this.currentStep();
      if (step) {
        this.stepChanged.emit(step.traceType);
        this.store().add(
          UserGuideComponent.STORE_KEY_LAST_INDEX,
          String(this.currentStepIndex()),
        );
        this.store().add(
          UserGuideComponent.STORE_KEY_PREFIX + step.category,
          'true',
        );
      }
      setTimeout(() => this.updateHighlight(), 0);
    });
  }

  ngOnInit() {
    const lastIndexStr = this.store().get(
      UserGuideComponent.STORE_KEY_LAST_INDEX,
    );
    if (lastIndexStr) {
      const index = Number(lastIndexStr);
      if (index >= 0 && index < this.steps().length) {
        this.currentStepIndex.set(index);
      }
    }
  }

  nextStep() {
    if (!this.isLastStep()) {
      this.currentStepIndex.update((i) => i + 1);
    } else {
      this.completeGuide();
    }
  }

  prevStep() {
    if (!this.isFirstStep()) {
      this.currentStepIndex.update((i) => i - 1);
    }
  }

  restartGuide() {
    this.currentStepIndex.set(0);
    this.store().clear(UserGuideComponent.STORE_KEY_LAST_INDEX);
  }

  skipCategory() {
    const currentCategory = this.currentStep().category;
    const steps = this.steps();
    const nextIdx = steps.findIndex(
      (step, i) =>
        i > this.currentStepIndex() && step.category !== currentCategory,
    );
    this.store().add(
      UserGuideComponent.STORE_KEY_PREFIX + currentCategory,
      'true',
    );
    if (nextIdx !== -1) {
      this.currentStepIndex.set(nextIdx);
    } else {
      this.completeGuide();
    }
  }

  completeGuide() {
    this.store().clear(UserGuideComponent.STORE_KEY_LAST_INDEX);
    this.close();
  }

  close() {
    this.closed.emit();
  }

  onWindowResize() {
    this.updateHighlight();
  }

  private getLoadedTraceTypes(): TraceType[] {
    const types: TraceType[] = [];
    let hasSearch = false;
    for (const viewer of this.viewers()) {
      if (viewer) {
        for (const trace of viewer.getTraces()) {
          if (trace.isPerfetto()) {
            hasSearch = true;
          }
          types.push(trace.type);
        }
      }
    }
    if (hasSearch) {
      types.push(TraceType.SEARCH);
    }
    return types;
  }

  private resolveTraceType(traceTypeStr: string): TraceType | undefined {
    switch (traceTypeStr) {
      case 'SURFACE_FLINGER':
        return TraceType.SURFACE_FLINGER;
      case 'WINDOW_MANAGER':
        return TraceType.WINDOW_MANAGER;
      case 'INPUT_EVENT_MERGED':
        return TraceType.INPUT_EVENT_MERGED;
      case 'PROTO_LOG':
        return TraceType.PROTO_LOG;
      case 'VIEW_CAPTURE':
        return TraceType.VIEW_CAPTURE;
      case 'SEARCH':
        return TraceType.SEARCH;
      default:
        return undefined;
    }
  }

  private updateHighlight() {
    const selector = this.currentStep().targetSelector;
    if (selector) {
      const element = document.querySelector(selector);
      if (element) {
        const rect = element.getBoundingClientRect();
        this.highlightStyle.set({
          top: `${rect.top}px`,
          left: `${rect.left}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          position: 'fixed',
          border: '3px solid var(--primary)',
          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.6)',
          zIndex: 999,
          pointerEvents: 'none',
          borderRadius: '4px',
          transition: 'all 0.3s ease',
        });
        return;
      }
    }
    this.highlightStyle.set({});
  }
}

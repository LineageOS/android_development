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

import {computed, signal} from '@angular/core';

import {CollapsibleSection} from './collapsible_section';
import {CollapsibleSectionType} from './collapsible_section_type';

export class CollapsibleSections {
  readonly sections = signal<CollapsibleSection[]>([]);
  private readonly sectionsMap = computed(() => {
    return new Map(this.sections().map((s) => [s.type, s]));
  });

  constructor(sections: CollapsibleSection[]) {
    this.sections.set(sections);
  }

  readonly areAllSectionsExpanded = computed(() => {
    return this.collapsedSections().length === 0;
  });

  readonly collapsedSections = computed(() => {
    return this.sections().filter((s) => s.isCollapsed);
  });

  getSection(type: CollapsibleSectionType): CollapsibleSection|undefined {
    return this.sectionsMap().get(type);
  }

  isSectionCollapsed(sectionType: CollapsibleSectionType): boolean {
    return this.sectionsMap().get(sectionType)?.isCollapsed ?? false;
  }

  onCollapseStateChange(
      sectionType: CollapsibleSectionType,
      isCollapsed: boolean,
  ) {
    this.sections.update(
        (sections) => sections.map(
            (s) => (s.type === sectionType ? {...s, isCollapsed} : s)),
    );
  }
}

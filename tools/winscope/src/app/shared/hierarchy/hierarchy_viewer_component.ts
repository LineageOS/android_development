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

import {computed, Directive, output} from '@angular/core';
import {ViewerComponent} from '@app/shared/viewers/viewer_component';
import {
  isElementVisible,
  isInputTextField,
  KeyboardEventKey,
} from '@common/dom';
import {UiDataHierarchy} from '@ui/shared/hierarchy/ui_data_hierarchy';
import {UiHierarchyTreeNode} from '@ui/shared/hierarchy/ui_hierarchy_tree_node';
import {TextFilter} from '@ui/shared/user_input/text_filter';
import {UserOptions} from '@ui/shared/user_input/user_options';

@Directive({
  host: {
    '(document:keydown)': 'onDocumentKeyDown($event)',
  },
})
export class HierarchyViewerComponent<
  T extends UiDataHierarchy,
> extends ViewerComponent<T> {
  readonly onHierarchyFilterChange = output<TextFilter>();
  readonly onHighlightedNodeChange = output<UiHierarchyTreeNode>();
  readonly onHierarchyPinnedChange = output<UiHierarchyTreeNode>();
  readonly onHierarchyUserOptionsChange = output<UserOptions>();

  readonly pinnedIds = computed(() => {
    return this.inputData()?.pinnedItems.map((node) => node.id) ?? [];
  });

  onDocumentKeyDown(event: KeyboardEvent) {
    if (
      event.key !== KeyboardEventKey.ESCAPE &&
      event.key !== KeyboardEventKey.ENTER
    ) {
      return;
    }
    if (!isElementVisible(this.elementRef.nativeElement)) {
      return;
    }
    if (isInputTextField(event.target as HTMLElement)) {
      return;
    }
    if (event.key === KeyboardEventKey.ENTER) {
      if (
        event.target &&
        event.target !== document &&
        event.target !== document.body &&
        event.target !== document.documentElement
      ) {
        return;
      }
    }
    const inputData = this.inputData();
    if (!inputData) {
      return;
    }
    const hierarchyUserOptions = inputData.hierarchyUserOptions;
    const keyNavigationOption = hierarchyUserOptions['keyNavigation'];
    if (!keyNavigationOption) {
      return;
    }

    const shouldEnable = event.key === KeyboardEventKey.ENTER;
    if (keyNavigationOption.enabled === shouldEnable) {
      return;
    }

    const newOptions = {
      ...hierarchyUserOptions,
      'keyNavigation': {
        ...keyNavigationOption,
        'enabled': shouldEnable,
      },
    };
    this.onHierarchyUserOptionsChange.emit(newOptions);
  }
}

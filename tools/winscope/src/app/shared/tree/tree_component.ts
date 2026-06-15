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

import {afterNextRender, ChangeDetectionStrategy, ChangeDetectorRef, Component, effect, ElementRef, HostListener, inject, input, output, signal, TemplateRef, untracked, viewChild,} from '@angular/core';
import {VirtualRow, VirtualScrollViewportComponent,} from '@app/shared/scroll/virtual_scroll_viewport_component';
import {assertDefined} from '@common/assert';
import {KeyboardEventKey} from '@common/dom';
import {MouseEventButton} from '@common/mouse_event_button';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {RectShowState} from '@ui/shared/rects/rect_show_state';
import {FlattenedTreeRow} from '@ui/shared/tree/flattened_tree_row';
import {UiTreeNode} from '@ui/shared/tree/ui_tree_node';
import {isHighlighted} from '@ui/shared/tree/ui_tree_node_helpers';
import {RectShowStateChangeDetail} from '@ui/shared/viewers/viewer_event_details';

import {TreeNodeComponent} from './tree_node_component';
import {TreeNodeHeightPredictor} from './tree_node_height_predictor';

@Component({
  selector: 'tree-view',
  standalone: true,
  imports: [VirtualScrollViewportComponent, VirtualRow, TreeNodeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tree_component.ng.html',
  styleUrls: ['tree_component.scss'],
  host: {
    'tabindex': '0',
    '[class.arrow-navigation-enabled]': 'handleArrowPress()',
  },
})
export class TreeComponent<T extends UiTreeNode> {
  readonly isHighlighted = isHighlighted;
  readonly isRowVisible = (index: number) => {
    return this.virtualScrollViewport().isIndexVisible(index) ?? false;
  };
  readonly filteredRows = signal<Array<FlattenedTreeRow<T>>>([]);
  handlingArrowPress = false;
  viewInitialized = false;

  readonly nodeRows = input.required<ReadonlyArray<FlattenedTreeRow<T>>>();
  readonly heightPredictor = input.required<TreeNodeHeightPredictor<T>>();
  readonly store = input<InMemoryStorage>(new InMemoryStorage());
  readonly isFlattened = input<boolean>(false);
  readonly highlightedItem = input<string>('');
  readonly pinnedItems = input<readonly UiTreeNode[]>([]);
  readonly itemsClickable = input<boolean>(false);
  readonly rectIdToShowState = input<Map<string, RectShowState>>();
  readonly handleArrowPress = input<boolean>(false);
  readonly dataView = input<TemplateRef<unknown>>();
  readonly showCopyButtons = input<boolean>(false);

  // Conditionally use stored states. Some traces (e.g. transactions) do not
  // provide items with the "stable id" field needed to search values in the
  // storage.
  readonly useStoredExpandedState = input<boolean>(false);

  readonly highlightedChange = output<T>();
  readonly pinnedItemChange = output<T>();
  readonly rectShowStateChange = output<RectShowStateChangeDetail>();

  readonly virtualScrollViewport =
      viewChild.required<VirtualScrollViewportComponent>('treeContainer');

  readonly levelOffset = 24;

  elementRef: ElementRef<HTMLElement> = inject(ElementRef);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private isMouseDown = false;
  private selectionAnchor: number|undefined = undefined;
  private selectionFocus: number|undefined = undefined;

  constructor() {
    effect(() => {
      this.heightPredictor().setViewportWidthCallback(() => {
        if (!this.viewInitialized) {
          return undefined;
        }
        return this.virtualScrollViewport()
            .elementRef.nativeElement.clientWidth;
      });
    });

    effect(() => {
      const rows = this.nodeRows();
      let i = 0;
      while (i < rows.length) {
        const row = rows[i];
        const isExpanded = !this.isCollapsedInStore(row.storeKey);
        if (!isExpanded) {
          i = this.setExpandedValue(row, isExpanded, false);
        } else {
          i++;
        }
      }
    });

    effect(() => {
      this.highlightedItem();
      this.handlingArrowPress = false;
    });

    effect(() => {
      const rows = this.nodeRows();
      const highlightedItem = this.highlightedItem();

      // Untracked to avoid creating a dependency on the filteredRows signal,
      // as this effect should not depend on changes to that signal, but only
      // write updates to it - otherwise we end up with a scroll update every
      // time filteredRows is updated.
      untracked(() => {
        const highlightedRow = rows.find((r) => r.node.id === highlightedItem);
        if (highlightedRow) {
          this.expandParentIfCollapsed(highlightedRow, false);
        }
        this.updateRenderedNodes();
        const index = this.filteredRows().findIndex(
            (n: FlattenedTreeRow<T>) => n.node.id === highlightedItem,
        );
        if (index === -1) {
          return;
        }
        if (!this.isRowVisible(index)) {
          this.scrollToIndex(index - 1);
        }
      });
    });

    afterNextRender(() => {
      this.viewInitialized = true;
    });
  }

  onNodeClick(event: MouseEvent, row: FlattenedTreeRow<T>) {
    event.preventDefault();
    if (window.getSelection()?.type === 'range') {
      return;
    }

    const isDoubleClick = event.detail === 2;
    if (!this.isFlattened() && !row.node.isLeaf() && isDoubleClick) {
      event.preventDefault();
      this.toggleTree(row);
    } else {
      this.highlightedChange.emit(row.node);
    }
  }

  isPinned(node: T): boolean {
    const pinnedItems = this.pinnedItems();
    if (pinnedItems && node.canBePinned()) {
      return pinnedItems.map((item) => item.id).includes(node.id);
    }
    return false;
  }

  isClickable(node: T): boolean {
    return !node.isLeaf() || this.itemsClickable();
  }

  toggleTree(row: FlattenedTreeRow<T>) {
    this.setExpandedValue(row, !this.isExpanded(row));
  }

  expandTree(row: FlattenedTreeRow<T>) {
    const j = this.setExpandedValue(row, true, false);
    let i = row.originalIndex;
    while (i < j) {
      const innerRow = this.nodeRows()[i];
      if (!innerRow.localExpandedState) {
        this.setExpandedValue(innerRow, true, false);
      }
      i++;
    }
    this.updateRenderedNodes();
  }

  expandParentIfCollapsed(
      row: FlattenedTreeRow<T>,
      updateRenderedNodes = true,
  ) {
    let prevDepth = row.depth;
    for (let i = row.originalIndex - 1; i >= 0; i--) {
      const prevRow = this.nodeRows()[i];
      if (prevRow.depth < prevDepth) {
        prevDepth = prevRow.depth;
        if (!prevRow.localExpandedState) {
          this.setExpandedValue(prevRow, true, false);
        }
      }
    }
    if (updateRenderedNodes) {
      this.updateRenderedNodes();
    }
  }

  isExpanded(row: FlattenedTreeRow<T>): boolean {
    return row.node.isLeaf() || row.localExpandedState;
  }

  hasSelectedChild(node: T): boolean {
    if (node.isLeaf()) {
      return false;
    }
    return node.getAllChildren().some(
        (child) => this.highlightedItem() === child.id);
  }

  getShowStateIcon(node: T): string|undefined {
    if (!node.hasShowState()) {
      return undefined;
    }
    const showState = this.rectIdToShowState()?.get(node.id);
    if (showState === undefined) {
      return undefined;
    }
    return showState === RectShowState.SHOW ? 'visibility' : 'visibility_off';
  }

  showFullOpacity(node: T): boolean {
    if (!node.hasShowState()) return true;
    const rectIdToShowState = this.rectIdToShowState();
    if (rectIdToShowState === undefined) return true;
    const showState = rectIdToShowState.get(node.id);
    return showState === RectShowState.SHOW;
  }

  toggleRectShowState(node: T) {
    const currentShowState = assertDefined(
        this.rectIdToShowState()?.get(node.id),
    );
    const newShowState = currentShowState === RectShowState.HIDE ?
        RectShowState.SHOW :
        RectShowState.HIDE;
    this.rectShowStateChange.emit(
        new RectShowStateChangeDetail(node.id, newShowState),
    );
  }

  scrollToIndex(index: number) {
    if (index >= this.filteredRows().length) {
      return;
    }
    this.virtualScrollViewport().scrollToIndex(index);
    this.changeDetectorRef.markForCheck();
  }

  onVisibleRangeChanged() {
    this.updateRenderedNodes();
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent) {
    if (event.button !== MouseEventButton.MAIN) {
      return;
    }
    if (!this.elementRef.nativeElement.contains(event.target as Node)) {
      return;
    }
    this.isMouseDown = true;
    this.selectionAnchor = undefined;
    this.selectionFocus = undefined;
    this.updateSelection(event);
  }

  @HostListener('document:mousemove', ['$event'])
  onDocumentMouseMove(event: MouseEvent) {
    if (event.button === MouseEventButton.MAIN && this.isMouseDown) {
      this.updateSelection(event);
    }
  }

  @HostListener('document:mouseup', ['$event'])
  onDocumentMouseUp(event: MouseEvent) {
    if (event.button !== MouseEventButton.MAIN) {
      return;
    }
    if (this.isMouseDown) {
      this.updateSelection(event);
      this.isMouseDown = false;
    }
  }

  @HostListener('document:selectionchange', ['$event'])
  onDocumentSelectionChange(event: Event) {
    if (this.isMouseDown) {
      this.updateSelection();
    }
  }

  @HostListener('document:copy', ['$event'])
  onDocumentCopy(event: ClipboardEvent) {
    if (this.selectionAnchor === undefined ||
        this.selectionFocus === undefined) {
      return;
    }
    const sel = window.getSelection();
    if (!sel || !sel.focusNode) {
      return;
    }
    if (!this.elementRef.nativeElement.contains(sel.focusNode)) {
      return;
    }

    const minIndex = Math.min(this.selectionAnchor, this.selectionFocus);
    const maxIndex = Math.max(this.selectionAnchor, this.selectionFocus);

    const rows = this.filteredRows();
    if (minIndex < 0 || maxIndex >= rows.length) {
      return;
    }

    if (minIndex === maxIndex) {
      const isFullyInside = sel.anchorNode &&
          this.elementRef.nativeElement.contains(sel.anchorNode) &&
          this.elementRef.nativeElement.contains(sel.focusNode);

      if (isFullyInside && sel.rangeCount > 0 && sel.toString().length > 0) {
        return;
      }
    }

    const copiedText = rows.slice(minIndex, maxIndex + 1)
                           .map((row) => this.getNodeCopyText(row.node))
                           .join('\n');

    event.clipboardData?.setData('text/plain', copiedText);
    event.preventDefault();
  }

  @HostListener('keydown', ['$event'])
  onHostKeyDown(event: KeyboardEvent) {
    if (event.key === KeyboardEventKey.ESCAPE) {
      this.catchEvent(event);
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return;
    }

    if (!this.handleArrowPress() || this.handlingArrowPress) {
      return;
    }
    const domRect = this.elementRef.nativeElement.getBoundingClientRect();
    const componentVisible = domRect.height > 0 && domRect.width > 0;
    if (!componentVisible) {
      return;
    }

    if (event.key === KeyboardEventKey.ARROW_LEFT) {
      this.catchEvent(event);
      this.handlingArrowPress = true;
      this.onLeftArrowPress();
    } else if (event.key === KeyboardEventKey.ARROW_RIGHT) {
      this.catchEvent(event);
      this.handlingArrowPress = true;
      this.onRightArrowPress();
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent) {
    if (!this.handleArrowPress() || this.handlingArrowPress) {
      return;
    }
    const domRect = this.elementRef.nativeElement.getBoundingClientRect();
    const componentVisible = domRect.height > 0 && domRect.width > 0;
    if (!componentVisible) {
      return;
    }
    if (event.key === KeyboardEventKey.ARROW_DOWN ||
        event.key === KeyboardEventKey.ARROW_UP) {
      this.catchEvent(event);
      this.handlingArrowPress = true;
      this.selectAdjacentNode(event.key === KeyboardEventKey.ARROW_UP);
    }
  }

  private onLeftArrowPress() {
    const nodeRows = [...this.nodeRows()];
    const currentIndex = this.findCurrentHighlightedRowIndex(nodeRows);
    if (currentIndex === undefined) {
      this.handlingArrowPress = false;
      return;
    }
    const currentRow = nodeRows[currentIndex];
    if (!currentRow.node.isLeaf() && this.isExpanded(currentRow)) {
      this.setExpandedValue(currentRow, false);
      this.handlingArrowPress = false;
      return;
    }
    if (currentRow.depth > 0) {
      for (let i = currentIndex - 1; i >= 0; i--) {
        if (nodeRows[i].depth < currentRow.depth) {
          this.highlightedChange.emit(nodeRows[i].node);
          return;
        }
      }
    }
    this.handlingArrowPress = false;
  }

  private onRightArrowPress() {
    const nodeRows = [...this.nodeRows()];
    const currentIndex = this.findCurrentHighlightedRowIndex(nodeRows);
    if (currentIndex === undefined) {
      this.handlingArrowPress = false;
      return;
    }
    const currentRow = nodeRows[currentIndex];
    if (currentRow.node.isLeaf()) {
      this.handlingArrowPress = false;
      return;
    }
    if (!this.isExpanded(currentRow)) {
      this.setExpandedValue(currentRow, true);
      this.handlingArrowPress = false;
      return;
    }
    const nextRow = nodeRows[currentIndex + 1];
    if (nextRow && nextRow.depth === currentRow.depth + 1) {
      this.highlightedChange.emit(nextRow.node);
    } else {
      this.handlingArrowPress = false;
    }
  }

  private findCurrentHighlightedRowIndex(
      nodeRows: Array<FlattenedTreeRow<T>>,
      ): number|undefined {
    if (this.isFlattened()) {
      return undefined;
    }
    if (nodeRows.length === 0) {
      return undefined;
    }
    const highlightedItem = this.highlightedItem();
    const currentHighlightedIndex = highlightedItem.length > 0 ?
        nodeRows.findIndex((n) => n.node.id === highlightedItem) :
        -1;
    if (currentHighlightedIndex === -1) {
      return undefined;
    }
    const currentRow = nodeRows[currentHighlightedIndex];
    return currentHighlightedIndex;
  }

  private selectAdjacentNode(getPrevious: boolean) {
    const nodeRows = this.nodeRows();
    if (nodeRows.length === 0) {
      this.handlingArrowPress = false;
      return;
    }
    const highlightedItem = this.highlightedItem();
    const currentHighlightedIndex = highlightedItem.length > 0 ?
        nodeRows.findIndex((n) => n.node.id === highlightedItem) :
        -1;
    let newIndex: number|undefined;
    if (currentHighlightedIndex === -1) {
      newIndex = getPrevious ? nodeRows.length - 1 : 0;
    } else {
      if (getPrevious) {
        for (let i = currentHighlightedIndex - 1; i >= 0; i--) {
          if (!nodeRows[i].isHiddenByCollapsedParent) {
            newIndex = i;
            break;
          }
        }
      } else {
        for (let i = currentHighlightedIndex + 1; i < nodeRows.length; i++) {
          if (!nodeRows[i].isHiddenByCollapsedParent) {
            newIndex = i;
            break;
          }
        }
      }
    }
    if (newIndex === undefined) {
      this.handlingArrowPress = false;
      return;
    }
    const newRow = nodeRows[newIndex];
    if (!newRow) {
      this.handlingArrowPress = false;
      return;
    }
    this.highlightedChange.emit(newRow.node);
  }

  private setExpandedValue(
      row: FlattenedTreeRow<T>,
      isExpanded: boolean,
      updateRenderedNodes = true,
      ): number {
    if (this.useStoredExpandedState()) {
      const store = this.store();
      if (isExpanded) {
        store.clear(row.storeKey);
      } else {
        store.add(row.storeKey, 'true');
      }
    }
    row.localExpandedState = isExpanded;
    let j = row.originalIndex + 1;
    let lastCollapsedDepth: number|undefined;
    const nodeRows = this.nodeRows();
    while (j < nodeRows.length) {
      const nextRow = nodeRows[j];
      if (nextRow.depth <= row.depth) {
        break;
      }
      if (!nextRow.localExpandedState) {
        lastCollapsedDepth = Math.min(
            nextRow.depth,
            lastCollapsedDepth ?? nextRow.depth,
        );
      } else if (
          nextRow.depth === lastCollapsedDepth && nextRow.localExpandedState) {
        lastCollapsedDepth = undefined;
      }
      if (lastCollapsedDepth === undefined ||
          nextRow.depth <= lastCollapsedDepth) {
        nextRow.isHiddenByCollapsedParent = !isExpanded;
      }
      j++;
    }
    if (updateRenderedNodes) {
      this.updateRenderedNodes();
    }
    return j;
  }

  private updateRenderedNodes() {
    this.filteredRows.set(
        this.nodeRows().filter((n) => !n.isHiddenByCollapsedParent),
    );
  }

  private isCollapsedInStore(storeKey: string): boolean {
    return this.store().get(storeKey) !== undefined;
  }

  private updateSelection(event?: MouseEvent) {
    if (!this.isMouseDown) {
      return;
    }
    const sel = window.getSelection();
    if (!sel) {
      return;
    }

    const anchorItemId = this.getItemIdFromNode(sel.anchorNode ?? undefined);

    let focusItemId = this.getItemIdFromNode(sel.focusNode ?? undefined);
    if (focusItemId === undefined && event?.target) {
      focusItemId = this.getItemIdFromNode(event.target);
    }

    if (this.selectionAnchor === undefined) {
      this.selectionAnchor = anchorItemId ?? focusItemId;
    }

    this.selectionFocus = focusItemId ?? this.selectionFocus ?? anchorItemId;
  }

  private getItemIdFromNode(node?: Node|EventTarget): number|undefined {
    if (!(node instanceof Node)) {
      return undefined;
    }
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    const treeNode = (el as Element)?.closest('[item-id]');
    if (treeNode && this.elementRef.nativeElement.contains(treeNode)) {
      const id = Number(treeNode.getAttribute('item-id'));
      if (!isNaN(id)) {
        return id;
      }
    }
    return undefined;
  }

  private getNodeCopyText(node: T): string {
    return node.getCopyText() ?? node.getDisplayName();
  }

  private catchEvent(event: KeyboardEvent) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    event.preventDefault();
  };
}

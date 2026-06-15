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

import {Clipboard, ClipboardModule} from '@angular/cdk/clipboard';
import {Component, TemplateRef, viewChild} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MatIconModule} from '@angular/material/icon';
import {MatTooltipModule} from '@angular/material/tooltip';
import {VirtualRow, VirtualScrollViewportComponent,} from '@app/shared/scroll/virtual_scroll_viewport_component';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {MouseEventButton} from '@common/mouse_event_button';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {RectShowState} from '@ui/shared/rects/rect_show_state';
import {FlattenedTreeRow} from '@ui/shared/tree/flattened_tree_row';
import {ChildTreeNode, MockUiTreeBuilder,} from '@ui/shared/tree/testing/mock_ui_tree_builder';
import {UiTreeNode} from '@ui/shared/tree/ui_tree_node';
import {flattenNodesToRows} from '@ui/shared/tree/ui_tree_node_helpers';

import {TreeComponent} from './tree_component';
import {TreeNodeComponent} from './tree_node_component';
import {TreeNodeHeightPredictor} from './tree_node_height_predictor';

describe('TreeComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: TreeComponent<UiTreeNode>;
  let dom: DOMTestHelper<TreeComponent<UiTreeNode>>;
  let mockCopyText: jasmine.Spy;
  let scrollSpy: jasmine.Spy<() => Promise<void>>|undefined;

  beforeEach(async () => {
    mockCopyText = jasmine.createSpy();
    await TestBed
        .configureTestingModule({
          providers: [{provide: Clipboard, useValue: {copy: mockCopyText}}],
          imports: [
            MatTooltipModule,
            MatIconModule,
            ClipboardModule,
            VirtualRow,
            VirtualScrollViewportComponent,
            TreeComponent,
            TreeNodeComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(TreeComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('nodeRows', makeNodeRows(makeTree()));
    dom.setComponentInput(
        'heightPredictor',
        new MockHeightPredictor(
            component.elementRef,
            (index: number) => {
              return component.filteredRows().at(index);
            }),
    );
    spyOn(component.highlightedChange, 'emit')
        .and.callFake(
            (node: UiTreeNode) => {
              dom.setComponentInput('highlightedItem', node.id);
            },
        );
  });

  afterEach(async () => {
    scrollSpy = undefined;
    await dom.whenStable();
  });

  it('can be created', async () => {
    await dom.whenStable();
    expect(component).toBeTruthy();
  });

  it('shows node', async () => {
    await waitForNodeStability();
    expect(dom.find('tree-node')).toBeDefined();
  });

  it('can identify if a parent node has a selected child', async () => {
    await waitForNodeStability();
    const treeNode = dom.get('tree-node');
    treeNode.checkClassName('child-selected', false);
    dom.setComponentInput('highlightedItem', '2 Child2');
    await dom.whenStable();
    treeNode.checkClassName('child-selected', true);
  });

  it('highlights node and inner node upon click', async () => {
    await waitForNodeStability();
    const treeNodes = dom.findAll('tree-node');
    await treeNodes[0].click();
    expect(component.highlightedItem()).toBe(component.nodeRows()[0].node.id);
    await treeNodes[1].click();
    expect(component.highlightedItem()).toBe(component.nodeRows()[1].node.id);
  });

  it('toggles tree upon node double click', async () => {
    await waitForNodeStability();
    const toggleButton = dom.get('.toggle-tree-btn');
    toggleButton.checkTextExact('arrow_drop_down');
    checkIsExpanded(true);
    await doubleClickFirstNode();
    toggleButton.checkTextExact('chevron_right');
    checkIsExpanded(false);
  });

  it('toggles tree without recursively expanding children', async () => {
    await waitForNodeStability();
    expect(dom.find('#nodeChild1')).toBeDefined();

    const nestedNodeToggle = dom.get('tree-node#nodeChild0 .toggle-tree-btn');
    await nestedNodeToggle.click();
    expect(dom.find('#nodeChild1')).toBeUndefined();

    const rootNodeToggle = dom.get('.toggle-tree-btn');
    await rootNodeToggle.click();
    checkIsExpanded(false);

    await rootNodeToggle.click();
    expect(dom.find('#nodeChild1')).toBeUndefined();
  });

  it('does not toggle tree in flat mode on double click', async () => {
    dom.setComponentInput('isFlattened', true);
    await waitForNodeStability();
    await doubleClickFirstNode();
    checkIsExpanded(true);
  });

  it('pins node on click', async () => {
    await waitForNodeStability();
    const spy = spyOn(component.pinnedItemChange, 'emit');
    await dom.findAndClick('.pin-node-btn');
    expect(spy).toHaveBeenCalled();
  });

  it('expands tree on expand tree button click', async () => {
    await waitForNodeStability();
    await doubleClickFirstNode();
    checkIsExpanded(false);
    await dom.findAndClick('.expand-tree-btn');
    checkIsExpanded(true);
  });

  it('expands tree recursively expanding children', async () => {
    await waitForNodeStability();
    expect(dom.find('#nodeChild1')).toBeDefined();

    await dom.get('tree-node#nodeChild0 .toggle-tree-btn').click();
    expect(dom.find('#nodeChild1')).toBeUndefined();

    await dom.get('.toggle-tree-btn').click();
    await dom.get('.expand-tree-btn').click();
    expect(dom.find('#nodeChild1')).toBeDefined();
  });

  it('expands any hidden parents on node selection', async () => {
    await waitForNodeStability();
    await doubleClickFirstNode();
    checkIsExpanded(false);
    dom.setComponentInput('highlightedItem', '79 Child79');
    await waitForNodeStability();
    checkIsExpanded(true);
  });

  it('scrolls selected node only if not in view', async () => {
    await restrictElementHeight();
    await waitForNodeStability();
    await checkNodeScrolling();
  });

  it('scrolls selected node if not in view even if pinned', async () => {
    await restrictElementHeight();

    const nodeRows = component.nodeRows();
    dom.setComponentInput('pinnedItems', [
      assertDefined(nodeRows.find((row) => row.node.name === 'Child78')).node,
      assertDefined(nodeRows.find((row) => row.node.name === 'Child79')).node,
    ]);
    await waitForNodeStability();
    await checkNodeScrolling();
  });

  it('does not scroll when filteredRows only changes', async () => {
    await restrictElementHeight();
    dom.setComponentInput('highlightedItem', 'Root node');
    await waitForNodeStability();

    dom.setComponentInput('highlightedItem', '79 Child79');
    await waitForNodeStability();
    const spy = getScrollSpy();
    expect(spy).toHaveBeenCalledTimes(1);
    spy.calls.reset();

    component.filteredRows.set([...component.filteredRows()]);
    await dom.whenStable();
    expect(spy).not.toHaveBeenCalled();
  });

  it('sets initial expanded state to true by default for all nodes',
     async () => {
       await waitForNodeStability();
       checkIsExpanded(true);
       expect(
           component.nodeRows().every((row) => {
             return row.localExpandedState && !row.isHiddenByCollapsedParent;
           }),
           )
           .toBeTrue();
     });

  it('sets initial expanded state to false if collapse state exists in store',
     async () => {
       dom.setComponentInput('useStoredExpandedState', true);
       await waitForNodeStability();
       // tree expanded by default
       checkIsExpanded(true);

       // tree collapsed
       await doubleClickFirstNode();
       checkIsExpanded(false);

       // tree collapsed state retained
       dom.setComponentInput('nodeRows', makeNodeRows(makeTree()));
       await dom.whenStable();
       checkIsExpanded(false);
     });

  it('renders show state button if applicable', async () => {
    await waitForNodeStability();
    expect(dom.find('.toggle-rect-show-state-btn')).toBeUndefined();

    const id = component.nodeRows()[0].node.id;
    dom.setComponentInput(
        'rectIdToShowState',
        new Map([[id, RectShowState.HIDE]]),
    );
    await dom.whenStable();
    dom.get('.toggle-rect-show-state-btn').checkTextExact('visibility_off');

    dom.setComponentInput(
        'rectIdToShowState',
        new Map([[id, RectShowState.SHOW]]),
    );
    await dom.whenStable();
    dom.get('.toggle-rect-show-state-btn').checkTextExact('visibility');
  });

  it('handles show state button click', async () => {
    const nodeRows = component.nodeRows();
    dom.setComponentInput(
        'rectIdToShowState',
        new Map([[nodeRows[0].node.id, RectShowState.HIDE]]),
    );
    await waitForNodeStability();
    const button = dom.get('.toggle-rect-show-state-btn');
    button.checkTextExact('visibility_off');

    let id = '';
    spyOn(component.rectShowStateChange, 'emit').and.callFake((detail) => {
      id = detail.rectId;
      component.rectIdToShowState()?.set(detail.rectId, detail.state);
    });
    await button.click();
    expect(component.rectIdToShowState()?.get(id)).toEqual(RectShowState.SHOW);
    await button.click();
    expect(component.rectIdToShowState()?.get(id)).toEqual(RectShowState.HIDE);
  });

  it('shows node at full opacity when applicable', async () => {
    await waitForNodeStability();
    expect(dom.find('.node.full-opacity')).toBeDefined();

    const node = component.nodeRows()[0].node;
    dom.setComponentInput(
        'rectIdToShowState',
        new Map([[node.id, RectShowState.SHOW]]),
    );
    await dom.whenStable();
    expect(dom.find('.node.full-opacity')).toBeDefined();

    const tree =
        new MockUiTreeBuilder().setId(node.id).setName(node.name).build();
    tree.setHasShowState(false);
    dom.setComponentInput('nodeRows', makeNodeRows(tree));
    await dom.whenStable();
    expect(dom.find('.node.full-opacity')).toBeDefined();
  });

  it('shows node at non-full opacity when applicable', async () => {
    dom.setComponentInput('rectIdToShowState', new Map([]));
    await waitForNodeStability();
    expect(dom.find('.node.full-opacity')).toBeUndefined();

    dom.setComponentInput(
        'rectIdToShowState',
        new Map([[component.nodeRows()[0].node.id, RectShowState.HIDE]]),
    );
    await dom.whenStable();
    expect(dom.find('.node.full-opacity')).toBeUndefined();
  });

  it('copies text via copy button without selecting node', async () => {
    const node = component.nodeRows()[0].node;
    const tree =
        new MockUiTreeBuilder().setId(node.id).setName(node.name).build();
    tree.setCopyText('copy text');
    dom.setComponentInput('nodeRows', makeNodeRows(tree));
    dom.setComponentInput('showCopyButtons', true);
    await waitForNodeStability();

    const spy = spyOn(component, 'onNodeClick');
    await dom.findAndClick('.icon-wrapper-copy button');
    expect(mockCopyText).toHaveBeenCalledWith('copy text');
    expect(spy).not.toHaveBeenCalled();
  });

  it('handles arrow down press', async () => {
    await allowArrowPresses();
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('RootNode Root node');
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('0 Child0');
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('1 Child1');
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('2 Child2');
  });

  it('handles arrow down press when on last row', async () => {
    dom.setComponentInput('highlightedItem', '79 Child79');
    await allowArrowPresses();
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('79 Child79');
  });

  it('handles arrow up press', async () => {
    await allowArrowPresses();
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('79 Child79');
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('78 Child78');
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('77 Child77');
  });

  it('handles arrow up press when on first row', async () => {
    dom.setComponentInput('highlightedItem', 'RootNode Root node');
    await allowArrowPresses();
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('RootNode Root node');
  });

  it('arrow up/down press robust to no current trees', async () => {
    dom.setComponentInput('nodeRows', []);
    await allowArrowPresses();
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('');
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('');
  });

  it('arrow up/down press skips nodes hidden by collapsed parent', async () => {
    await allowArrowPresses();
    await dom.get('#nodeChild0 .toggle-tree-btn').click();
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('RootNode Root node');
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('0 Child0');
    await dom.keydownArrowDown(true);
    expect(component.highlightedItem()).toBe('2 Child2');
    await dom.keydownArrowUp(true);
    expect(component.highlightedItem()).toBe('0 Child0');
  });

  it('handles arrow right press on closed node', async () => {
    dom.setComponentInput('highlightedItem', '0 Child0');
    await allowArrowPresses(true);
    await dom.get('#nodeChild0 .toggle-tree-btn').click();
    expect(dom.find('#nodeChild1')).toBeUndefined();
    await dom.keydownArrowRight();
    expect(component.highlightedItem()).toBe('0 Child0');
    expect(dom.find('#nodeChild1')).toBeDefined();
  });

  it('handles arrow right press on open node', async () => {
    dom.setComponentInput('highlightedItem', 'RootNode Root node');
    await allowArrowPresses(true);
    await dom.keydownArrowRight();
    expect(component.highlightedItem()).toBe('0 Child0');
    await dom.keydownArrowRight();
    expect(component.highlightedItem()).toBe('1 Child1');
  });

  it('handles arrow right press on leaf node', async () => {
    dom.setComponentInput('highlightedItem', '1 Child1');
    await allowArrowPresses(true);
    await dom.keydownArrowRight();
    expect(component.highlightedItem()).toBe('1 Child1');
  });

  it('handles arrow left press on open node', async () => {
    dom.setComponentInput('highlightedItem', '0 Child0');
    await allowArrowPresses(true);
    expect(dom.find('#nodeChild1')).toBeDefined();
    await dom.keydownArrowLeft();
    expect(component.highlightedItem()).toBe('0 Child0');
    expect(dom.find('#nodeChild1')).toBeUndefined();
  });

  it('handles arrow left press on child node that is closed or leaf',
     async () => {
       dom.setComponentInput('highlightedItem', '1 Child1');
       await allowArrowPresses(true);
       await dom.keydownArrowLeft();
       expect(component.highlightedItem()).toBe('0 Child0');
       await dom.keydownArrowLeft();
       expect(component.highlightedItem()).toBe('0 Child0');
       expect(dom.find('#nodeChild1')).toBeUndefined();
       await dom.keydownArrowLeft();
       expect(component.highlightedItem()).toBe('RootNode Root node');
     });

  it('handles arrow left press on root node that is closed', async () => {
    dom.setComponentInput('highlightedItem', 'RootNode Root node');
    await allowArrowPresses(true);
    await dom.get('.toggle-tree-btn').click();
    await dom.keydownArrowLeft();
    expect(component.highlightedItem()).toBe('RootNode Root node');
  });

  it('ignores arrow left/right press but handles up/down when tree is not focused',
     async () => {
       dom.setComponentInput('highlightedItem', 'RootNode Root node');
       await allowArrowPresses();
       // tree is not focused (activeElement is body)
       await dom.keydownArrowRight(true);
       expect(component.highlightedItem()).toBe('RootNode Root node');
       await dom.keydownArrowLeft(true);
       expect(component.highlightedItem()).toBe('RootNode Root node');
       await dom.keydownArrowDown(true);
       expect(component.highlightedItem()).toBe('0 Child0');
       await dom.keydownArrowUp(true);
       expect(component.highlightedItem()).toBe('RootNode Root node');
     });

  it('unfocuses tree when escape key is pressed', async () => {
    await allowArrowPresses(true);
    expect(document.activeElement).toBe(component.elementRef.nativeElement);
    await dom.keydownEsc();
    expect(document.activeElement).not.toBe(component.elementRef.nativeElement);
  });

  it('passes input template for data view to tree node', async () => {
    await restrictElementHeight();
    const templateFixture = TestBed.createComponent(TestTemplateComponent);
    const templateComponent = templateFixture.componentInstance;
    templateFixture.detectChanges();
    const testTemplate = templateComponent.template();

    dom.setComponentInput('dataView', testTemplate);
    await waitForNodeStability();

    const nodes = dom.findAllByDirective(TreeNodeComponent);
    expect(nodes.length).toBeGreaterThan(0);
    nodes.forEach((node) => {
      expect(node.dataView()).toEqual(testTemplate);
    });
  });

  it('copies hidden intermittent nodes when scrolled out of view', async () => {
    await waitForNodeStability();
    const treeNodes = dom.findAll('tree-node');
    expect(treeNodes.length).toBeGreaterThan(5);

    const mockRange = document.createRange();
    mockRange.setStart(treeNodes[0].getHTMLElement(), 0);
    mockRange.setEnd(treeNodes[5].getHTMLElement(), 0);

    const {copySpy, setDataSpy} = await simulateSelectionAndCopy(
        treeNodes[0].getHTMLElement(),
        treeNodes[5].getHTMLElement(),
        mockRange,
    );
    expect(copySpy).toHaveBeenCalled();
    expect(setDataSpy).toHaveBeenCalled();
    const copiedText = setDataSpy.calls.mostRecent().args[1];
    expect(copiedText.split('\n').length).toBe(6);
  });

  it('does not intercept copy if selection starts outside the tree component',
     async () => {
       await waitForNodeStability();
       const treeNodes = dom.findAll('tree-node');
       expect(treeNodes.length).toBeGreaterThan(2);
       const {outsideDiv, realRange} = createOutsideDivAndRealRange(
           treeNodes[0].getHTMLElement(),
       );

       const {copySpy, setDataSpy} = await simulateSelectionAndCopy(
           outsideDiv,
           treeNodes[1].getHTMLElement(),
           realRange,
       );
       expect(copySpy).not.toHaveBeenCalled();
       expect(setDataSpy).not.toHaveBeenCalled();
     });

  it('does not intercept copy if selection finishes outside the tree component',
     async () => {
       await waitForNodeStability();
       const firstNode = dom.get('tree-node').getHTMLElement();
       const {outsideDiv, realRange} = createOutsideDivAndRealRange(firstNode);

       const {copySpy, setDataSpy} = await simulateSelectionAndCopy(
           firstNode,
           outsideDiv,
           realRange,
       );
       expect(copySpy).not.toHaveBeenCalled();
       expect(setDataSpy).not.toHaveBeenCalled();
     });

  function createOutsideDivAndRealRange(startNode: HTMLElement) {
    const parent = component.elementRef.nativeElement.parentNode as HTMLElement;
    const outsideDiv = document.createElement('div');
    outsideDiv.id = 'outside-content';
    outsideDiv.textContent = 'Content outside component';
    parent.appendChild(outsideDiv);
    const realRange = document.createRange();
    realRange.setStart(startNode, 0);
    realRange.setEnd(outsideDiv, 1);
    return {outsideDiv, realRange};
  }

  async function simulateSelectionAndCopy(
      startTarget: HTMLElement,
      endTarget: HTMLElement,
      mockRange: Range,
      ): Promise<{copySpy: jasmine.Spy; setDataSpy: jasmine.Spy}> {
    const mockSelection = {
      anchorNode: startTarget,
      focusNode: endTarget,
      rangeCount: 1,
      getRangeAt: () => mockRange,
      toString: () => 'partial selection',
    } as unknown as Selection;
    spyOn(window, 'getSelection').and.returnValue(mockSelection);

    const mousedown = new MouseEvent('mousedown', {
      button: MouseEventButton.MAIN,
    });
    Object.defineProperty(mousedown, 'target', {value: startTarget});
    await dom.dispatchEventInDocument(mousedown);

    const mousemove = new MouseEvent('mousemove', {
      button: MouseEventButton.AUXILIARY,
    });
    Object.defineProperty(mousemove, 'target', {value: endTarget});
    await dom.dispatchEventInDocument(mousemove);

    const mouseup = new MouseEvent('mouseup', {button: MouseEventButton.MAIN});
    Object.defineProperty(mouseup, 'target', {value: endTarget});
    await dom.dispatchEventInDocument(mouseup);

    const clipboardEvent = new ClipboardEvent('copy');
    const copySpy = spyOn(clipboardEvent, 'preventDefault');
    const setDataSpy = jasmine.createSpy<(_: string, data: string) => void>(
        'setData',
    );
    Object.defineProperty(clipboardEvent, 'clipboardData', {
      value: {setData: setDataSpy},
    });
    await dom.dispatchEventInDocument(clipboardEvent);

    return {copySpy, setDataSpy};
  }

  function makeNodeRows(tree: UiTreeNode) {
    return flattenNodesToRows([tree], true, false, '');
  }

  function makeTree() {
    const children: ChildTreeNode[] = [];
    for (let i = 0; i < 40; i++) {
      const parentId = i * 2;
      const childId = parentId + 1;
      children.push({
        id: parentId.toString(),
        name: `Child${parentId}`,
        children: [{id: childId.toString(), name: `Child${childId}`}],
      });
    }
    return new MockUiTreeBuilder()
        .setId('RootNode')
        .setName('Root node')
        .setChildren(children)
        .build();
  }

  async function doubleClickFirstNode() {
    await dom.get('tree-node').dispatchEvent(new MouseEvent('click', {
      detail: 2
    }));
  }

  function checkIsExpanded(isExpanded: boolean) {
    const visibleNodes = dom.findAll('tree-node').length;
    if (isExpanded) {
      expect(visibleNodes).toBeGreaterThanOrEqual(20);
    } else {
      expect(visibleNodes).toBe(1);
    }
  }

  async function checkNodeScrolling() {
    dom.setComponentInput('highlightedItem', 'Root node');
    await waitForNodeStability();

    dom.setComponentInput('highlightedItem', '79 Child79');
    await waitForNodeStability();
    const spy = getScrollSpy();
    expect(spy).toHaveBeenCalledTimes(1);

    dom.setComponentInput('highlightedItem', '78 Child78');
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);
  }

  function getScrollSpy(): jasmine.Spy<() => Promise<void>> {
    if (!scrollSpy) {
      scrollSpy = spyOn(
                      component.virtualScrollViewport(),
                      'scrollToIndex',
                      )
                      .and.callThrough();
    }
    return scrollSpy;
  }

  async function waitForNodeStability() {
    await dom.whenStable();
    await getScrollSpy().calls.mostRecent()?.returnValue;
  }

  async function restrictElementHeight() {
    const htmlElement = dom.getHTMLElement();
    htmlElement.style.height = '500px';
    htmlElement.style.display = 'flex';
    htmlElement.style.flexDirection = 'column';
    await dom.whenStable();
  }

  async function allowArrowPresses(withFocus = false) {
    dom.setComponentInput('handleArrowPress', true);
    await dom.whenStable();
    if (withFocus) {
      component.elementRef.nativeElement.focus();
    }
  }
});

@Component({
  selector: 'test-component',
  template: `
    <ng-template #testTemplate let-node="node">
      <span class="test-node-name"> {{node.name}} </span>
      <span class="test-node-id"> {{node.id}} </span>
    </ng-template>
  `,
})
class TestTemplateComponent {
  template = viewChild.required<TemplateRef<unknown>>('testTemplate');
}

class MockHeightPredictor extends TreeNodeHeightPredictor<UiTreeNode> {
  protected override getRowWidth(
      _: FlattenedTreeRow<UiTreeNode>,
      fullWidth: number,
      ): number {
    return fullWidth;
  }

  protected override getTextWidths(node: UiTreeNode): number[] {
    return [node.getDisplayName().length * this.charWidth];
  }
}

/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {ProviderToken, Type} from '@angular/core';
import {ComponentFixture} from '@angular/core/testing';
import {By} from '@angular/platform-browser';
import {assertDefined} from '@common/assert';
import {KeyboardEventCode, KeyboardEventKey, KeyboardEventKeyCode,} from '@common/dom';
import {MouseEventButton} from '@common/mouse_event_button';

/**
 * Helper class for testing components with DOM elements.
 *
 * @template T The type of the component under test.
 */
export class DOMTestHelper<T> {
  constructor(
      private fixture: ComponentFixture<T>,
      private root: HTMLElement,
  ) {}

  // only to be used when by design the component does not know that a variable
  // has been changed e.g. a spy return value has been set in a test
  markForCheck() {
    this.fixture.changeDetectorRef.markForCheck();
  }

  // only to be used when by design the component does not know that a variable
  // has been changed e.g. an HTML element style has been changed
  detectChanges() {
    this.fixture.detectChanges();
  }

  async markForCheckAndWaitStable() {
    this.markForCheck();
    await this.whenStable();
  }

  async whenStable() {
    await this.fixture.whenStable();
  }

  async whenRenderingDone() {
    await this.fixture.whenRenderingDone();
  }

  find(selector: string): DOMTestHelper<T>|undefined {
    const element = this.root.querySelector<HTMLElement>(selector);
    return element ? new DOMTestHelper(this.fixture, element) : undefined;
  }

  findAll(selector: string): Array<DOMTestHelper<T>> {
    const helpers: Array<DOMTestHelper<T>> = [];
    this.root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      helpers.push(new DOMTestHelper(this.fixture, el));
    });
    return helpers;
  }

  findByDirective<T>(component: Type<T>): T|undefined {
    return (
        this.fixture.debugElement.query(By.directive(component))
            ?.componentInstance ??
        undefined);
  }

  findAllByDirective<T>(component: Type<T>): T[] {
    return this.fixture.debugElement.queryAll(By.directive(component))
        .map((el) => {
          return el.componentInstance;
        });
  }

  findByToken<T>(token: ProviderToken<T>): T|undefined {
    return this.fixture.debugElement.injector.get(token, undefined) ??
        undefined;
  }

  findInDocument(selector: string): DOMTestHelper<T>|undefined {
    const element = document.querySelector<HTMLElement>(selector);
    return element ? new DOMTestHelper(this.fixture, element) : undefined;
  }

  findAllInDocument(selector: string): Array<DOMTestHelper<T>> {
    const helpers: Array<DOMTestHelper<T>> = [];
    document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      helpers.push(new DOMTestHelper(this.fixture, el));
    });
    return helpers;
  }

  get(selector: string): DOMTestHelper<T> {
    return assertDefined(this.find(selector));
  }

  getInDocument(selector: string): DOMTestHelper<T> {
    return assertDefined(this.findInDocument(selector));
  }

  async click() {
    this.root.click();
    await this.whenStable();
  }

  async openContextMenu() {
    await this.dispatchEvent(new MouseEvent('contextmenu'));
  }

  async shiftAndClick() {
    const shiftAndClick = new MouseEvent('click', {shiftKey: true});
    await this.dispatchEvent(shiftAndClick);
  }

  async doubleClick() {
    this.root.dispatchEvent(new MouseEvent('dblclick'));
    await this.whenStable();
  }

  async secondaryClick() {
    this.root.dispatchEvent(
        new MouseEvent('click', {button: MouseEventButton.SECONDARY}),
    );
    await this.whenStable();
  }

  async findAndClick(selector: string): Promise<DOMTestHelper<T>> {
    const element = this.get(selector);
    await element.click();
    return element;
  }

  async findAndClickByIndex(
      selector: string,
      index: number,
      ): Promise<DOMTestHelper<T>> {
    const element = this.findAll(selector)[index];
    await element.click();
    return element;
  }

  async findAndClickInDocument(selector: string): Promise<DOMTestHelper<T>> {
    const element = this.getInDocument(selector);
    await element.click();
    return element;
  }

  async clickByIndexAndWaitStable(selector: string, index: number) {
    const element = this.findAll(selector)[index];
    await element.click();
  }

  async clickLastAndWaitStable(selector: string) {
    const elements = this.findAll(selector);
    const element = elements[elements.length - 1];
    await element.click();
  }

  async clickBackdrop() {
    await this.findAndClickInDocument('.cdk-overlay-backdrop');
  }

  async findAndDispatchInput(
      field: string,
      value: string,
      ): Promise<DOMTestHelper<T>> {
    const input = this.get(field + ' input');
    await input.dispatchInput(value);
    return input;
  }

  async dispatchInput(value: string) {
    if (!(this.root instanceof HTMLInputElement ||
          this.root instanceof HTMLTextAreaElement)) {
      throw new Error('cannot dispatch input on node ' + this.root.nodeName);
    }
    this.root.value = value;
    await this.dispatchEvent(new Event('input'));
  }

  isMatSelectOpen(): boolean {
    return (
        this.findInDocument('.mat-mdc-select-panel') !== undefined ||
        this.findInDocument('.mat-select-panel') !== undefined);
  }

  async openMatSelect() {
    const trigger =
        this.find('.mat-select-trigger') ?? this.get('.mat-mdc-select-trigger');
    await trigger.click();
    await trigger.whenRenderingDone();
  }

  async clickMatOption() {
    const panel = this.getMatSelectPanel();
    await panel.findAndClick('mat-option');
  }

  getMatSelectPanel(): DOMTestHelper<T> {
    return (
        this.findInDocument('.mat-select-panel') ??
        this.getInDocument('.mat-mdc-select-panel'));
  }

  findMatTooltipPanel(): DOMTestHelper<T>|undefined {
    return (
        this.findInDocument('.mat-tooltip-panel') ??
        this.findInDocument('.mat-mdc-tooltip-panel'));
  }

  getSnackBar(): DOMTestHelper<T> {
    return this.getInDocument('snack-bar');
  }

  addEventListener(event: string, listener: (event: Event) => void) {
    this.root.addEventListener(event, listener);
  }

  async keydownEnter(init?: KeyboardEventInit, toDocument = false) {
    const params = {key: KeyboardEventKey.ENTER};
    Object.assign(params, init);
    const event = new KeyboardEvent('keydown', params);
    if (toDocument) {
      await this.dispatchEventInDocument(event);
    } else {
      await this.dispatchEvent(event);
    }
  }

  async keydownEsc(toDocument = false) {
    await this.keydownByKey(KeyboardEventKey.ESCAPE, toDocument);
  }

  async keydownSpace() {
    const event = new KeyboardEvent('keydown', {
      keyCode: KeyboardEventKeyCode.SPACE,
      bubbles: true,
    });
    await this.dispatchEvent(event);
  }

  async keydownMediaTrackNext(toDocument = false) {
    await this.keydownByKey(KeyboardEventKey.MEDIA_TRACK_NEXT, toDocument);
  }

  async keydownMediaTrackPrevious(toDocument = false) {
    await this.keydownByKey(KeyboardEventKey.MEDIA_TRACK_PREVIOUS, toDocument);
  }

  async keydownArrowLeft(toDocument = false, target?: HTMLElement) {
    await this.keydownByKey(KeyboardEventKey.ARROW_LEFT, toDocument, target);
  }

  async keydownArrowRight(toDocument = false, target?: HTMLElement) {
    await this.keydownByKey(KeyboardEventKey.ARROW_RIGHT, toDocument, target);
  }

  async keydownArrowUp(toDocument = false, target?: HTMLElement) {
    await this.keydownByKey(KeyboardEventKey.ARROW_UP, toDocument, target);
  }

  async keydownArrowDown(toDocument = false) {
    await this.keydownByKey(KeyboardEventKey.ARROW_DOWN, toDocument);
  }

  async keydownCtrlAToSelectPanel() {
    const keydownCtrlA = new KeyboardEvent('keydown', {
      code: KeyboardEventCode.A,
      ctrlKey: true,
    });
    const panel = this.getMatSelectPanel();
    await panel.dispatchEvent(keydownCtrlA);
  }

  async focusOut() {
    await this.dispatchEvent(new FocusEvent('focusout'));
  }

  async dragElement(x: number, y: number, button = MouseEventButton.MAIN) {
    const {left, top} = this.root.getBoundingClientRect();
    await this.dispatchMouseEvent(
        this.root,
        'mousedown',
        left,
        top,
        0,
        0,
        button,
    );
    await this.dispatchMouseEvent(
        document,
        'mousemove',
        left + 1,
        top,
        1,
        y,
        button,
    );
    await this.dispatchMouseEvent(
        document,
        'mousemove',
        left + x,
        top + y,
        x,
        y,
        button,
    );
    await this.dispatchMouseEvent(
        document,
        'mouseup',
        left + x,
        top + y,
        x,
        y,
        button,
    );
  }

  async dispatchEvent(event: Event, detectChanges = false) {
    this.root.dispatchEvent(event);
    if (detectChanges) {
      this.markForCheck();
      this.detectChanges();
    }
    await this.whenStable();
  }

  async dispatchEventInDocument(event: Event) {
    document.dispatchEvent(event);
    await this.whenStable();
  }

  getHTMLElement<T extends HTMLElement>() {
    return this.root as T;
  }

  getText(): string|undefined {
    return this.root.textContent?.trim() ?? undefined;
  }

  checkText(value: string) {
    expect(this.getText() ?? '').toContain(value);
  }

  checkTextExact(value: string) {
    expect(this.getText()).toEqual(value);
  }

  checkInnerHTML(value: string, isPresent = true) {
    if (isPresent) {
      expect(this.root.innerHTML).toContain(value);
    } else {
      expect(this.root.innerHTML).not.toContain(value);
    }
  }

  checkClassName(value: string, isPresent = true) {
    if (isPresent) {
      expect(this.root.className).toContain(value);
    } else {
      expect(this.root.className).not.toContain(value);
    }
  }

  checkClassNameExact(value: string, isPresent = true) {
    if (isPresent) {
      expect(this.root.className).toEqual(value);
    } else {
      expect(this.root.className).not.toEqual(value);
    }
  }

  checkInputChecked(value: boolean) {
    expect(this.root).toBeInstanceOf(HTMLInputElement);
    expect((this.root as HTMLInputElement).checked).toEqual(value);
  }

  checkDisabled(value: boolean) {
    if (!value && !('disabled' in this.root)) {
      return;
    }
    expect('disabled' in this.root).toBeTrue();
    expect((this.root as HTMLInputElement).disabled).toEqual(value);
  }

  checkValue(value: string) {
    const hasValue = 'value' in this.root;
    if (hasValue) {
      expect((this.root as HTMLInputElement).value).toEqual(value);
    } else {
      expect(value.length).toBe(0);
    }
  }

  updateValue(value: string) {
    (this.root as HTMLInputElement).value = value;
  }

  async checkSectionCollapseAndExpand(selector: string, sectionTitle: string) {
    const section = this.get(selector);
    section.get('collapsible-section-title .section-title')
        .checkTextExact(sectionTitle);
    await section.findAndClick('collapsible-section-title button');
    section.checkClassName('collapsed');
    const collapsedSection = this.get('collapsed-sections .collapsed-section');
    collapsedSection.checkTextExact(sectionTitle + '  arrow_right');
    await collapsedSection.click();
    this.checkNoCollapsedSectionButtons();
  }

  checkNoCollapsedSectionButtons() {
    const collapsedSections = this.get('collapsed-sections');
    expect(collapsedSections.find('.collapsed-section')).toBeUndefined();
  }

  async hover(): Promise<void> {
    await this.dispatchEvent(
        new MouseEvent('mouseenter', {bubbles: true, cancelable: true}),
    );
    await this.dispatchEvent(
        new MouseEvent('mouseover', {bubbles: true, cancelable: true}),
    );
    await this.whenRenderingDone();
  }

  async unhover(): Promise<void> {
    await this.dispatchEvent(
        new MouseEvent('mouseleave', {bubbles: true, cancelable: true}),
    );
    await this.dispatchEvent(
        new MouseEvent('mouseout', {bubbles: true, cancelable: true}),
    );
    await this.whenRenderingDone();
  }

  async checkTooltip(text: string|undefined) {
    await this.dispatchEvent(new Event('mouseenter'));
    await this.whenRenderingDone();

    const panel = this.findMatTooltipPanel();
    if (text !== undefined) {
      assertDefined(panel).checkText(text);
    } else {
      expect(panel).toBeUndefined();
    }
    await this.dispatchEvent(new Event('mouseleave'));
    await this.whenRenderingDone();
  }

  setComponentInput(name: string, value: unknown) {
    this.fixture.componentRef.setInput(name, value);
  }

  destroy() {
    this.fixture.destroy();
  }

  private async dispatchMouseEvent(
      source: Node,
      type: string,
      screenX: number,
      screenY: number,
      clientX: number,
      clientY: number,
      button = MouseEventButton.MAIN,
  ) {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: false,
      composed: true,
      view: window,
      detail: 1,
      screenX,
      screenY,
      clientX,
      clientY,
      buttons: 1,
      button,
    });
    source.dispatchEvent(event);
    await this.whenStable();
  }

  private async keydownByKey(
      key: string,
      toDocument = false,
      target?: HTMLElement,
  ) {
    const event = new KeyboardEvent('keydown', {key});
    if (target) {
      spyOnProperty(event, 'target').and.returnValue(target);
    }
    if (toDocument) {
      await this.dispatchEventInDocument(event);
    } else {
      await this.dispatchEvent(event);
    }
  }
}

/**
 * Checks that the tooltips of the given elements match the expected tooltips.
 *
 * @param elements The elements to check.
 * @param expTooltips The expected tooltips.
 * @template T The type of the component under test.
 */
export async function checkTooltips<T>(
    elements: Array<DOMTestHelper<T>>,
    expTooltips: Array<string|undefined>,
) {
  for (const [index, el] of elements.entries()) {
    await el.checkTooltip(expTooltips[index]);
  }
}

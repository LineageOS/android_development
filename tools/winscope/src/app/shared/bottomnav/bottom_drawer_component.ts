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

import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  effect,
  ElementRef,
  forwardRef,
  inject,
  input,
  Signal,
  signal,
  ViewEncapsulation,
  WritableSignal,
} from '@angular/core';

interface Margins {
  top: number | undefined;
  bottom: number | undefined;
}

/**
 * This component corresponds to a drawer that can be opened on the drawer
 * container.
 */
@Component({
  selector: 'mat-drawer',
  exportAs: 'matDrawer',
  standalone: true,
  templateUrl: './bottom_drawer_component.ng.html',
  styleUrls: ['bottom_drawer_component.scss'],
  host: {
    'class': 'mat-drawer mat-drawer-bottom',
    '[attr.align]': 'null',
    '[style.transform]': 'isOpen() ? "none" : "translate3d(0, 100%, 0)"',
    '[style.visibility]': 'isOpen() ? "visible" : "hidden"',
    '[style.box-shadow]': 'isOpen() ? "" : "none"',
    '[style.transition]':
      '"transform 400ms cubic-bezier(0.25, 0.8, 0.25, 1), visibility 400ms cubic-bezier(0.25, 0.8, 0.25, 1)"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class MatDrawer {
  readonly mode = input<'push' | 'overlay'>('overlay');
  readonly baseHeight = input(0);
  readonly isOpen = signal(false);

  ngAfterViewInit() {
    requestAnimationFrame(() => {
      this.isOpen.set(true);
    });
  }
}

/**
 * This component corresponds to the content of the drawer container.
 */
@Component({
  selector: 'mat-drawer-content',
  standalone: true,
  templateUrl: './bottom_drawer_component_mat_drawer_content.ng.html',
  styleUrls: ['bottom_drawer_component_mat_drawer_content.scss'],
  host: {
    'class': 'mat-drawer-content',
    '[style.margin-top.px]': 'container.contentMargins().top',
    '[style.margin-bottom.px]': 'container.contentMargins().bottom',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class MatDrawerContent {
  container: MatDrawerContainer = inject(forwardRef(() => MatDrawerContainer));
}

/**
 * Container for Material drawers
 */
@Component({
  selector: 'mat-drawer-container',
  exportAs: 'matDrawerContainer',
  standalone: true,
  templateUrl: './bottom_drawer_component_mat_drawer_container.ng.html',
  styleUrls: ['bottom_drawer_component_mat_drawer_container.scss'],
  host: {
    class: 'mat-drawer-container',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class MatDrawerContainer {
  /** Drawer that belong to this container. */
  readonly drawer: Signal<MatDrawer | undefined> = contentChild(MatDrawer);
  readonly drawerView: Signal<ElementRef | undefined> = contentChild(
    MatDrawer,
    {read: ElementRef},
  );

  readonly content: Signal<MatDrawerContent | undefined> =
    contentChild(MatDrawerContent);

  readonly contentMargins: WritableSignal<Margins> = signal<Margins>({
    top: undefined,
    bottom: undefined,
  });

  private readonly ro: ResizeObserver;

  constructor() {
    this.ro = new ResizeObserver(() => {
      this.updateContentMargins();
    });

    effect(() => {
      this.drawer()?.mode();
      this.drawer()?.baseHeight();
      this.updateContentMargins();
    });

    effect((onCleanup) => {
      const el = this.drawerView()?.nativeElement;
      if (el) {
        this.ro.observe(el);
        onCleanup(() => this.ro.unobserve(el));
      }
    });
  }

  ngAfterViewInit() {
    this.updateContentMargins();
  }

  ngOnDestroy() {
    this.ro.disconnect();
  }

  private updateContentMargins() {
    let top: number | undefined = 0;
    let bottom: number | undefined = 0;

    const drawer = this.drawer();
    if (!drawer) {
      return;
    }
    const baseHeight = drawer.baseHeight();
    const height = this.getDrawerHeight();
    const shiftAmount =
      drawer.mode() === 'push' ? Math.max(0, height - baseHeight) : 0;

    top -= shiftAmount;
    bottom += baseHeight + shiftAmount;

    top = top || undefined;
    bottom = bottom || undefined;

    const curr = this.contentMargins();
    if (top !== curr.top || bottom !== curr.bottom) {
      this.contentMargins.set({top, bottom});
    }
  }

  private getDrawerHeight(): number {
    const drawerView = this.drawerView();
    return drawerView?.nativeElement
      ? drawerView.nativeElement.offsetHeight || 0
      : 0;
  }
}

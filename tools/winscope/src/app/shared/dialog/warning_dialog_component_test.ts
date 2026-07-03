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
import {Component, inject} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef,} from '@angular/material/dialog';
import {MatIconModule} from '@angular/material/icon';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';

import {WarningDialogComponent, WarningDialogData, WarningDialogResult,} from './warning_dialog_component';

describe('WarningDialogComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: TestHostComponent;
  let dom: DOMTestHelper<TestHostComponent>;

  beforeEach(async () => {
    await TestBed
        .configureTestingModule({
          imports: [
            NoopAnimationsModule,
            MatIconModule,
            MatDialogModule,
            MatCheckboxModule,
            MatButtonModule,
            WarningDialogComponent,
            TestHostComponent,
          ],
        })
        .compileComponents();
    const fixture = TestBed.createComponent(TestHostComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    await dom.whenStable();
  });

  it('can be created', async () => {
    expect(dom.findInDocument('warning-dialog')).toBeUndefined();
    await openAndReturnDialog();
  });

  it('renders custom title if provided', async () => {
    component.title = 'Custom Warning';
    const dialog = await openAndReturnDialog();
    const titleElement = dialog.get('.warning-dialog-title');
    titleElement.checkText('Custom Warning');
  });

  it('renders default title "Warning" if not provided', async () => {
    component.title = undefined;
    const dialog = await openAndReturnDialog();
    const titleElement = dialog.get('.warning-dialog-title');
    titleElement.checkText('Warning');
  });

  it('renders warning message, action boxes and buttons', async () => {
    const dialog = await openAndReturnDialog();

    const content = dialog.get('.warning-content');
    content.get('.warning-message').checkText('test message');

    const actionBoxContainer = content.get('.warning-action-boxes');
    actionBoxContainer.checkText('option1');
    actionBoxContainer.checkText('option2');

    const actionButtonContainer = content.get('.warning-action-buttons');
    actionButtonContainer.checkText('action1');
    actionButtonContainer.checkText('action2');
    actionButtonContainer.checkText('close message');
  });

  it('provides action text and selected options as dialog result on close',
     async () => {
       const dialog = await openAndReturnDialog();
       await dialog.findAndClick('.warning-action-buttons button');
       expect(component.dialogResult).toEqual({
         closeActionText: 'action1',
         selectedOptions: [],
       });
     });

  it('provides close text and selected options as dialog result on close',
     async () => {
       const dialog = await openAndReturnDialog();
       await dialog.clickLastAndWaitStable('.warning-action-buttons button');
       expect(component.dialogResult).toEqual({
         closeActionText: 'close message',
         selectedOptions: [],
       });
     });

  it('deselects options', async () => {
    await checkSelection([], [0, 0]);
  });

  it('updates selected options with multiple selection', async () => {
    await checkSelection(['option1', 'option2']);
  });

  it('updates selected options with only single selection', async () => {
    component.singleSelection = true;
    await checkSelection(['option2']);
  });

  async function openAndReturnDialog():
      Promise<DOMTestHelper<TestHostComponent>> {
    await dom.findAndClick('button');
    return dom.getInDocument('warning-dialog');
  }

  async function checkSelection(
      expectedOptions: string[],
      optionsToSelect = [0, 1],
  ) {
    const dialog = await openAndReturnDialog();
    const options = dialog.findAll('.warning-action-boxes mat-checkbox');
    for (const i of optionsToSelect) {
      await options[i].dispatchEvent(new Event('change'));
    }
    await dialog.clickLastAndWaitStable('.warning-action-buttons button');
    expect(component.dialogResult).toEqual({
      closeActionText: 'close message',
      selectedOptions: expectedOptions,
    });
  }

  @Component({
    selector: 'host-component',
    template: `
      <button (click)="onClick()"></button>
    `,
  })
  class TestHostComponent {
    dialogRef: MatDialogRef<WarningDialogComponent>|undefined;
    dialogResult: WarningDialogResult|undefined;
    singleSelection: boolean|undefined;
    title: string|undefined;

    dialog = inject(MatDialog);

    onClick() {
      const data: WarningDialogData = {
        title: this.title,
        message: 'test message',
        actions: ['action1', 'action2'],
        options: ['option1', 'option2'],
        closeText: 'close message',
        singleSelection: this.singleSelection,
      };
      this.dialogRef = this.dialog.open(WarningDialogComponent, {data});
      this.dialogRef.afterClosed().subscribe(
          async (result: WarningDialogResult) => {
            this.dialogResult = result;
          });
    }
  }
});

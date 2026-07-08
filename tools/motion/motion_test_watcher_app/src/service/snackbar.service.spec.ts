/*
 * Copyright 2026 Google LLC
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

import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SnackbarService } from './snackbar.service';
import { SnackbarComponent } from '../app/shared/components/snackbar/snackbar.component';

describe('SnackbarService', () => {
  let service: SnackbarService;
  let mockMatSnackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(() => {
    mockMatSnackBar = jasmine.createSpyObj('MatSnackBar', ['openFromComponent']);

    TestBed.configureTestingModule({
      providers: [
        SnackbarService,
        { provide: MatSnackBar, useValue: mockMatSnackBar }
      ]
    });

    service = TestBed.inject(SnackbarService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should show success snackbar with correct data and duration', () => {
    service.showSuccess('Success message', 4000);

    expect(mockMatSnackBar.openFromComponent).toHaveBeenCalledWith(
      SnackbarComponent,
      jasmine.objectContaining({
        duration: 4000,
        horizontalPosition: 'right',
        verticalPosition: 'bottom',
        data: { message: 'Success message', type: 'success', duration: 4000 }
      })
    );
  });

  it('should show error snackbar with correct data and duration', () => {
    service.showError('Error message', 6000);

    expect(mockMatSnackBar.openFromComponent).toHaveBeenCalledWith(
      SnackbarComponent,
      jasmine.objectContaining({
        duration: 6000,
        horizontalPosition: 'right',
        verticalPosition: 'bottom',
        data: { message: 'Error message', type: 'error', duration: 6000 }
      })
    );
  });
});

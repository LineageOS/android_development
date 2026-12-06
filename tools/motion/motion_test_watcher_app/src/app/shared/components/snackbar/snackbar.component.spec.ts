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

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { SnackbarComponent, SnackbarData } from './snackbar.component';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('SnackbarComponent', () => {
  let component: SnackbarComponent;
  let fixture: ComponentFixture<SnackbarComponent>;
  let mockSnackBarRef: jasmine.SpyObj<MatSnackBarRef<SnackbarComponent>>;

  const mockData: SnackbarData = {
    message: 'Test Success Message',
    type: 'success',
    duration: 3000
  };

  beforeEach(async () => {
    mockSnackBarRef = jasmine.createSpyObj('MatSnackBarRef', ['dismiss']);

    await TestBed.configureTestingModule({
      imports: [SnackbarComponent, NoopAnimationsModule],
      providers: [
        { provide: MAT_SNACK_BAR_DATA, useValue: mockData },
        { provide: MatSnackBarRef, useValue: mockSnackBarRef }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(SnackbarComponent);
    component = fixture.componentInstance;
  });

  it('should create the component with initial progress of 100', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
    expect(component.progress).toBe(100);
  });

  it('should render message and icon correctly based on injected MAT_SNACK_BAR_DATA', () => {
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('span')?.textContent).toContain('Test Success Message');

    const icon = compiled.querySelector('mat-icon');
    expect(icon?.textContent?.trim()).toBe('check_circle');
    expect(icon?.classList.contains('text-green-600')).toBeTrue();
  });

  it('should decrease progress to 0% after next animation frame', fakeAsync(() => {
    fixture.detectChanges(); // Trigger ngOnInit
    expect(component.progress).toBe(100);

    tick(16); // Fast-forward past animation frame paint loop
    expect(component.progress).toBe(0);
  }));

  it('should call dismiss on MatSnackBarRef when dismiss button clicked', () => {
    fixture.detectChanges();
    component.dismiss();
    expect(mockSnackBarRef.dismiss).toHaveBeenCalled();
  });

  it('should clean up the animationFrameId on destroy', fakeAsync(() => {
    fixture.detectChanges(); // Trigger ngOnInit and scheduler

    const cancelSpy = spyOn(window, 'cancelAnimationFrame').and.callThrough();
    fixture.destroy(); // Destroys component, triggers ngOnDestroy

    expect(cancelSpy).toHaveBeenCalled();
  }));
});

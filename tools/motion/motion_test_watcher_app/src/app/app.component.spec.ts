import { TestBed, ComponentFixture } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { GoldensService, ACCESS_TOKEN, SERVICE_PORT } from '../service/goldens.service';
import { ProgressTracker } from '../util/progress';
import { MatDialog } from '@angular/material/dialog';
import { ErrorService } from '../service/error.service';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { PreviewService } from '../service/preview.service';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { MotionGolden, DataSource } from '../model/golden';
import { TestResult } from '../model/enums';
import { AppError } from '../model/error';

describe('AppComponent', () => {
  let component: AppComponent;
  let fixture: ComponentFixture<AppComponent>;
  let goldensService: jasmine.SpyObj<GoldensService>;

  const mockGolden1: MotionGolden = {
    id: 'test1',
    testMethodName: 'testMethod',
    testClassName: 'TestClass',
    testTime: '2024-01-01T10:00:00Z',
    actualUrl: '',
    expectedUrl: '',
    goldenRepoPath: '',
    label: 'Test 1',
    result: TestResult.Passed,
    dataSource: DataSource.GERRIT,
    actualData: { frame_ids: [], features: [] },
    expectedData: { frame_ids: [], features: [] },
    videoUrl: undefined,
    goldenName: 'test1'
  };

  const mockGolden2: MotionGolden = {
    ...mockGolden1,
    testTime: '2024-01-01T11:00:00Z', // Different time
    label: 'Test 1 (Newer)'
  };

  beforeEach(async () => {
    const goldensServiceSpy = jasmine.createSpyObj('GoldensService', ['refreshGoldens', 'getTestModes', 'switchMode', 'fetchGerritGoldens', 'getGerritData']);
    goldensServiceSpy.getTestModes.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [AppComponent, HttpClientTestingModule, NoopAnimationsModule, MatSnackBarModule],
      providers: [
        { provide: GoldensService, useValue: goldensServiceSpy },
        { provide: ProgressTracker, useValue: { beginProgress: () => {}, endProgress: () => {}, isActive: false } },
        { provide: MatDialog, useValue: {} },
        { provide: ErrorService, useValue: { error$: of() } },
        { provide: PreviewService, useValue: { showMarker$: of(), setShowMarker: () => {}, updateFrames: () => {}, setCurrentFrameFromView: () => {} } },
        { provide: ACCESS_TOKEN, useValue: 'mock-token' },
        { provide: SERVICE_PORT, useValue: '8080' }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    component = fixture.componentInstance;
    goldensService = TestBed.inject(GoldensService) as jasmine.SpyObj<GoldensService>;
    fixture.detectChanges();
  });

  it('should create the app', () => {
    expect(component).toBeTruthy();
  });

  it('refreshGoldens should re-select the correct golden using id AND testTime', () => {
    // Initial state: mockGolden1 is selected
    component.goldens = [mockGolden1, mockGolden2];
    component.selectedGolden = mockGolden1;

    // Simulate refresh returning the same list but different objects
    const refreshedMockGolden1 = { ...mockGolden1 };
    const refreshedMockGolden2 = { ...mockGolden2 };
    goldensService.refreshGoldens.and.returnValue(of([refreshedMockGolden1, refreshedMockGolden2]));

    component.refreshGoldens(false);

    // Should re-select refreshedMockGolden1 because both ID and time match
    expect(component.selectedGolden).toBe(refreshedMockGolden1);
    expect(component.selectedGolden?.testTime).toBe(mockGolden1.testTime);
  });

  it('refreshGoldens should NOT re-select if only ID matches but time is different', () => {
    // Initial state: mockGolden1 is selected
    component.goldens = [mockGolden1];
    component.selectedGolden = mockGolden1;

    // Simulate refresh returning ONLY a newer run of the same test
    const refreshedMockGolden2 = { ...mockGolden2 };
    goldensService.refreshGoldens.and.returnValue(of([refreshedMockGolden2]));

    component.refreshGoldens(false);

    // Should NOT re-select mockGolden1 since it's no longer in the list (time changed)
    expect(component.selectedGolden).toBeNull();
  });

  it('selectedGolden setter should trigger previewService.setShowMarker', () => {
    const preview = TestBed.inject(PreviewService);
    spyOn(preview, 'setShowMarker');

    component.selectedGolden = mockGolden1;

    expect(preview.setShowMarker).toHaveBeenCalled();
  });

  it('switchMode should handle error on non-presubmit mode failures', () => {
    const errorResponse = throwError(() => new Error('API Error'));
    goldensService.switchMode.and.returnValue(errorResponse);
    spyOn(component, 'showErrorAlert');

    component.switchMode('mock-mode');

    expect(component.showErrorAlert).toHaveBeenCalled();
  });

  it('fetchMultipleJsonsFromGerrit should handle error on gerrit failures', () => {
    const errorResponse = throwError(() => new Error('API Error'));
    goldensService.fetchGerritGoldens.and.returnValue(errorResponse);
    spyOn(component, 'showErrorAlert');

    component.fetchMultipleJsonsFromGerrit([]);

    expect(component.showErrorAlert).toHaveBeenCalled();
  });

  it('fetchGerritData should handle error on single gerrit page failures', () => {
    const errorResponse = throwError(() => new Error('API Error'));
    goldensService.getGerritData.and.returnValue(errorResponse);
    spyOn(component, 'showErrorAlert');

    component.fetchGerritData('left', 'right');

    expect(component.showErrorAlert).toHaveBeenCalled();
  });

  it('refreshGoldens should handle error on API failures', () => {
    const errorResponse = throwError(() => new Error('API Error'));
    goldensService.refreshGoldens.and.returnValue(errorResponse);
    spyOn(component, 'showErrorAlert');

    component.refreshGoldens(false);

    expect(component.showErrorAlert).toHaveBeenCalled();
  });

  it('ngOnInit should handle error when getTestModes fails', () => {
    goldensService.getTestModes.and.returnValue(throwError(() => new Error('Modes Error')));
    spyOn(console, 'error');
    spyOn(component, 'showErrorAlert');

    component.ngOnInit();

    expect(console.error).toHaveBeenCalledWith('Failed to get test modes:', jasmine.any(Error));
    expect(component.showErrorAlert).toHaveBeenCalled();
  });

  it('showErrorAlert should open a snackbar with the error message', () => {
    const snackBar = TestBed.inject(MatSnackBar);
    spyOn(snackBar, 'open');

    component.showErrorAlert(new Error('Test Error message'));

    expect(snackBar.open).toHaveBeenCalledWith(
      'Some error occurred: Test Error message',
      'Dismiss',
      jasmine.any(Object)
    );
  });

  it('showErrorAlert should fall back gracefully if err is null or missing message property', () => {
    const snackBar = TestBed.inject(MatSnackBar);
    spyOn(snackBar, 'open');

    component.showErrorAlert(null);
    expect(snackBar.open).toHaveBeenCalledWith(
      'Some error occurred: Unknown error',
      'Dismiss',
      jasmine.any(Object)
    );

    component.showErrorAlert('Plain text error');
    expect(snackBar.open).toHaveBeenCalledWith(
      'Some error occurred: Plain text error',
      'Dismiss',
      jasmine.any(Object)
    );

    component.showErrorAlert({ code: 500, detail: 'some error' });
    expect(snackBar.open).toHaveBeenCalledWith(
      'Some error occurred: {"code":500,"detail":"some error"}',
      'Dismiss',
      jasmine.any(Object)
    );

    component.showErrorAlert({ message: 'Custom message in object' });
    expect(snackBar.open).toHaveBeenCalledWith(
      'Some error occurred: Custom message in object',
      'Dismiss',
      jasmine.any(Object)
    );
  });

  it('fetchMultipleJsonsFromGerrit should not add duplicate gerrit entries to testModes', () => {
    goldensService.fetchGerritGoldens.and.returnValue(of([]));
    component.testModes = [];

    // First call
    component.fetchMultipleJsonsFromGerrit([]);
    const initialCount = component.testModes.filter(m => m === 'gerrit').length;

    // Second call
    component.fetchMultipleJsonsFromGerrit([]);
    const finalCount = component.testModes.filter(m => m === 'gerrit').length;

    expect(initialCount).toBe(1);
    expect(finalCount).toBe(1);
  });

  it('fetchGerritData should not add duplicate gerrit entries to testModes', () => {
    goldensService.getGerritData.and.returnValue(of([]));
    component.testModes = [];

    // First call
    component.fetchGerritData('left', 'right');
    const initialCount = component.testModes.filter(m => m === 'gerrit').length;

    // Second call
    component.fetchGerritData('left', 'right');
    const finalCount = component.testModes.filter(m => m === 'gerrit').length;

    expect(initialCount).toBe(1);
    expect(finalCount).toBe(1);
  });
});

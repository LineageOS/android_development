import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestListComponent } from './test-list.component';
import { MotionGolden, DataSource } from '../model/golden';
import { TestResult } from '../model/enums';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ACCESS_TOKEN, SERVICE_PORT } from '../service/goldens.service';
import { MatSnackBarModule } from '@angular/material/snack-bar';

describe('TestListComponent', () => {
  let component: TestListComponent;
  let fixture: ComponentFixture<TestListComponent>;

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
    await TestBed.configureTestingModule({
      imports: [TestListComponent, NoopAnimationsModule, MatSnackBarModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ACCESS_TOKEN, useValue: 'test-token' },
        { provide: SERVICE_PORT, useValue: '8080' }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TestListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('isGoldenOpened should use unique ID (id + testTime)', () => {
    component.selectedGolden = mockGolden1;

    // Exact same object should be opened
    expect(component.isGoldenOpened(mockGolden1)).toBeTrue();

    // Object with same data but different reference should ALSO be opened
    const sameDataDifferentRef = { ...mockGolden1 };
    expect(component.isGoldenOpened(sameDataDifferentRef)).toBeTrue();

    // Different run of same test should NOT be opened
    expect(component.isGoldenOpened(mockGolden2)).toBeFalse();
  });

  it('toggleGoldenSelection should use unique ID (id + testTime)', () => {
    component.toggleGoldenSelection(mockGolden1, { checked: true });

    expect(component.isGoldenSelected(mockGolden1)).toBeTrue();
    expect(component.isGoldenSelected(mockGolden2)).toBeFalse();

    component.toggleGoldenSelection(mockGolden2, { checked: true });
    expect(component.isGoldenSelected(mockGolden2)).toBeTrue();

    component.toggleGoldenSelection(mockGolden1, { checked: false });
    expect(component.isGoldenSelected(mockGolden1)).toBeFalse();
    expect(component.isGoldenSelected(mockGolden2)).toBeTrue();
  });

  it('toggleAllBoxesSelection should select all with unique IDs', () => {
    component.filteredGoldens = [
      { key: 'group1', value: [mockGolden1, mockGolden2] }
    ];

    component.toggleAllBoxesSelection({ target: { checked: true } });

    expect(component.isGoldenSelected(mockGolden1)).toBeTrue();
    expect(component.isGoldenSelected(mockGolden2)).toBeTrue();
    expect(component.selectedGoldenIds.size).toBe(2);
  });

  it('panelOpened should set selectedGolden and emit selectedGoldenChange', () => {
    spyOn(component.selectedGoldenChange, 'emit');

    component.panelOpened(mockGolden1);

    expect(component.selectedGolden).toBe(mockGolden1);
    expect(component.selectedGoldenChange.emit).toHaveBeenCalledWith(mockGolden1);
  });

  it('panelClosed should clear selectedGolden and emit null if it was selected', () => {
    component.selectedGolden = mockGolden1;
    spyOn(component.selectedGoldenChange, 'emit');

    component.panelClosed(mockGolden1);

    expect(component.selectedGolden).toBeNull();
    expect(component.selectedGoldenChange.emit).toHaveBeenCalledWith(null);
  });

  it('panelClosed should NOT emit or clear if a different golden is closed', () => {
    component.selectedGolden = mockGolden1;
    spyOn(component.selectedGoldenChange, 'emit');

    component.panelClosed(mockGolden2);

    expect(component.selectedGolden).toBe(mockGolden1);
    expect(component.selectedGoldenChange.emit).not.toHaveBeenCalled();
  });
});

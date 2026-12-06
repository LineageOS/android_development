import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TimelineComponent } from './timeline.component';
import { FilterService } from '../service/filter.service';
import { ACCESS_TOKEN, SERVICE_PORT } from '../service/goldens.service';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { SimpleChange } from '@angular/core';
import { DataSource, MotionGolden } from '../model/golden';
import { TestResult } from '../model/enums';

describe('TimelineComponent', () => {
  let component: TimelineComponent;
  let fixture: ComponentFixture<TimelineComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TimelineComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ACCESS_TOKEN, useValue: 'test-token' },
        { provide: SERVICE_PORT, useValue: '8080' }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TimelineComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('Focus & Zoom', () => {
    it('should reset expanded graph index and clear global FilterService state when selected golden changes (refresh)', () => {
        const filterService = TestBed.inject(FilterService);
        spyOn(filterService, 'clearSelectedOptions');

        component.expandedGraphIdx = 5;
        const mockGolden: MotionGolden = {
            id: 'test',
            label: 'test',
            testMethodName: 'test',
            testClassName: 'class',
            testTime: new Date().toISOString(),
            result: TestResult.Passed,
            dataSource: DataSource.USER,
            actualData: { frame_ids: [0], features: [{ name: 'f', type: 'float', data_points: [0] }] },
            expectedData: { frame_ids: [0], features: [{ name: 'f', type: 'float', data_points: [0] }] },
            actualUrl: '',
            expectedUrl: '',
            goldenRepoPath: '',
            goldenName: 'test',
            videoUrl: undefined
        };

        component.selectedGolden = mockGolden;
        component.ngOnChanges({
            selectedGolden: new SimpleChange(null, mockGolden, true)
        });

        expect(component.expandedGraphIdx).toBe(-1);
        expect(filterService.clearSelectedOptions).toHaveBeenCalled();
    });

    it('should toggle expansion correctly via toggleGraph()', () => {
        component.featureNames = ['feat1', 'feat2'];
        component.toggleGraph('feat1');
        expect(component.expandedGraphIdx).toBe(0);

        component.toggleGraph('feat1'); // Toggle off
        expect(component.expandedGraphIdx).toBe(-1);

        component.toggleGraph('feat2'); // Switch
        expect(component.expandedGraphIdx).toBe(1);
    });
  });

  describe('Filtering & Counts', () => {
    it('should update visibleFeatureNames when filtering', () => {
        component.featureNames = ['feature1', 'feature2', 'feature3'];
        const filterOptions = [
            { id: 0, name: 'feature1', selected: true, passing: true },
            { id: 1, name: 'feature2', selected: false, passing: true },
            { id: 2, name: 'feature3', selected: true, passing: true }
        ];

        (component as any).receivedSelectedOptions = filterOptions.filter(o => o.selected);
        component.displayedData = filterOptions;

        (component as any).updateVisibleFeatures();

        expect(component.visibleFeatureNames.length).toBe(2);
        expect(component.visibleFeatureNames).toContain('feature1');
        expect(component.visibleFeatureNames).toContain('feature3');
        expect(component.visibleFeatureNames).not.toContain('feature2');
    });

    it('should correctly filter for "Failing features" only', () => {
        component.featureNames = ['passing1', 'failing1'];
        component.availableOptions = [
            { id: 1, name: 'passing1', selected: true, passing: true },
            { id: 2, name: 'failing1', selected: true, passing: false }
        ];

        // Simulate selecting the special "Failing features" filter
        (component as any).receivedSelectedOptions = [
            { id: -1, name: "Failing features", selected: true, passing: false }
        ];

        expect(component.shouldDisplayGraph('passing1')).toBeFalse();
        expect(component.shouldDisplayGraph('failing1')).toBeTrue();
    });
  });

  describe('arePointsEqual Point Comparison', () => {
    it('should treat matching NaN actual and expected values as equal/passing', () => {
      const mockPoints = [
        { frameId: 0, label: 0, actualValue: NaN, expectedValue: NaN }
      ];
      expect((component as any).arePointsEqual(mockPoints)).toBeTrue();
    });

    it('should treat mismatching NaN and number values as unequal/failing', () => {
      const mockPoints = [
        { frameId: 0, label: 0, actualValue: NaN, expectedValue: 50 },
        { frameId: 16, label: 16, actualValue: 50, expectedValue: NaN }
      ];
      expect((component as any).arePointsEqual(mockPoints)).toBeFalse();
    });
  });
});

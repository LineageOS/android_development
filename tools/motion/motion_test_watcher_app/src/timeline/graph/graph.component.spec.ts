import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GraphComponent } from './graph.component';
import { PreviewService } from '../../service/preview.service';
import { BehaviorSubject } from 'rxjs';
import { SimpleChange } from '@angular/core';
import { MotionGoldenData } from '../../model/golden';
import { LineGraphVisualization } from './line-graph-visualization';

describe('GraphComponent', () => {
  let component: GraphComponent;
  let fixture: ComponentFixture<GraphComponent>;
  let mockPreviewService: Partial<PreviewService>;

  beforeEach(async () => {
    mockPreviewService = {
      currentFrameFromView$: new BehaviorSubject<number | null>(0),
      showMarker$: new BehaviorSubject<boolean>(true),
      frameCount$: new BehaviorSubject<Array<string | number> | null>(null)
    };

    await TestBed.configureTestingModule({
      imports: [GraphComponent],
      providers: [
        { provide: PreviewService, useValue: mockPreviewService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(GraphComponent);
    component = fixture.componentInstance;

    // Mock chartContainer to prevent d3 errors in headless test
    component.chartContainer = {
      nativeElement: document.createElement('div')
    };
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have data length matching frame_ids length even if feature data is shorter', () => {
    const mockActualData: Partial<MotionGoldenData> = {
      frame_ids: [0, 10, 20, 30, 40], // 5 frames
      features: [
        {
          name: 'test-feature',
          type: 'float',
          data_points: [1.0, 2.0, 3.0] // Only 3 data points
        }
      ]
    };

    component.actualData = mockActualData as MotionGoldenData;
    component.featureName = 'test-feature';

    // Trigger ngOnChanges
    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const data = (component as any).data;
    expect(data.length).toBe(5);
    expect(data[0].x).toBe(0);
    expect(data[0].actualValue).toBe(1.0);
    expect(data[0].label).toBe(0);
    expect(data[2].actualValue).toBe(3.0);
    expect(data[3].actualValue).toBeUndefined();
    expect(data[4].actualValue).toBeUndefined();
  });

  it('should handle "before" and "after" frame IDs correctly', () => {
    const mockActualData: Partial<MotionGoldenData> = {
      frame_ids: ['before', 10, 20, 'after'],
      features: [
        {
          name: 'test-feature',
          type: 'float',
          data_points: [1.0, 2.0, 3.0, 4.0]
        }
      ]
    };

    component.actualData = mockActualData as MotionGoldenData;
    component.featureName = 'test-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const data = (component as any).data;
    expect(data[0].x).toBe(-40); // 10 - 50
    expect(data[3].x).toBe(70);  // 20 + 50
  });

  it('should handle categorical data points correctly', () => {
    const mockActualData: Partial<MotionGoldenData> = {
      frame_ids: [0, 10, 20],
      features: [
        {
          name: 'state-feature',
          type: 'string',
          data_points: ['idle', 'running', 'idle']
        }
      ]
    };

    component.actualData = mockActualData as MotionGoldenData;
    component.featureName = 'state-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'state-feature', true)
    });

    const data = (component as any).data;
    expect(data.length).toBe(3);
    expect(data[0].actualValue).toBe('idle');
    expect(data[1].actualValue).toBe('running');
    expect(data[2].actualValue).toBe('idle');

    const visualization = (component as any).visualization;
    expect(visualization).toBeDefined();
    expect((visualization as any).stringValues).toEqual(['idle', 'running']);
  });

  it('should treat features with "NaN" as numeric features', () => {
    const mockActualData: Partial<MotionGoldenData> = {
      frame_ids: [0, 10, 20],
      features: [
        {
          name: 'numeric-with-nan',
          type: 'float',
          data_points: ['NaN', 0.5, 1.0]
        }
      ]
    };

    component.actualData = mockActualData as MotionGoldenData;
    component.featureName = 'numeric-with-nan';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'numeric-with-nan', true)
    });

    const data = (component as any).data;
    expect(data[0].actualValue).toBeNaN();
    expect(data[1].actualValue).toBe(0.5);

    const visualization = (component as any).visualization;
    expect(visualization instanceof LineGraphVisualization).toBeTrue();
    // It should NOT have stringValues set (which would trigger categorical axis)
    expect((visualization as any).stringValues).toEqual([]);
  });

  it('should parse numeric strings and boolean strings as numbers', () => {
    const mockActualData: Partial<MotionGoldenData> = {
      frame_ids: [0, 10, 20, 30],
      features: [
        {
          name: 'mixed-types',
          type: 'float',
          data_points: ['0.5', '1.0', 'true', 'false']
        }
      ]
    };

    component.actualData = mockActualData as MotionGoldenData;
    component.featureName = 'mixed-types';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'mixed-types', true)
    });

    const data = (component as any).data;
    expect(data[0].actualValue).toBe(0.5);
    expect(data[1].actualValue).toBe(1);
    expect(data[2].actualValue).toBe(1); // true -> 1
    expect(data[3].actualValue).toBe(0); // false -> 0

    const visualization = (component as any).visualization;
    expect((visualization as any).stringValues).toEqual([]); // Numeric visualization
  });
});

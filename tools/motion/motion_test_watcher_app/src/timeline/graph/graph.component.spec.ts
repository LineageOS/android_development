import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GraphComponent } from './graph.component';
import { PreviewService } from '../../service/preview.service';
import { BehaviorSubject, of } from 'rxjs';
import { SimpleChange } from '@angular/core';

describe('GraphComponent', () => {
  let component: GraphComponent;
  let fixture: ComponentFixture<GraphComponent>;
  let mockPreviewService: any;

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
    const mockActualData = {
      frame_ids: [0, 10, 20, 30, 40], // 5 frames
      features: [
        {
          name: 'test-feature',
          type: 'float',
          data_points: [1.0, 2.0, 3.0] // Only 3 data points
        }
      ]
    };

    component.actualData = mockActualData as any;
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
    const mockActualData = {
      frame_ids: ['before', 10, 20, 'after'],
      features: [
        {
          name: 'test-feature',
          type: 'float',
          data_points: [1.0, 2.0, 3.0, 4.0]
        }
      ]
    };

    component.actualData = mockActualData as any;
    component.featureName = 'test-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActualData, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const data = (component as any).data;
    expect(data[0].x).toBe(-40); // 10 - 50
    expect(data[3].x).toBe(70);  // 20 + 50
  });
});

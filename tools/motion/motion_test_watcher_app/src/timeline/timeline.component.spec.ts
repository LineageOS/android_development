import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TimelineComponent } from './timeline.component';
import { ACCESS_TOKEN, SERVICE_PORT } from '../service/goldens.service';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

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

  describe('flattenFeatures', () => {
    it('should leave simple numeric features unchanged', () => {
      const features = [{
        name: 'simple',
        type: 'float',
        data_points: [1, 2, 3]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(1);
      expect(result[0].name).toBe('simple');
      expect(result[0].data_points).toEqual([1, 2, 3]);
    });

    it('should flatten array features (float[])', () => {
      const features = [{
        name: 'array',
        type: 'float[]',
        data_points: [[1, 10], [2, 20]]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(2);
      expect(result[0].name).toBe('array[0]');
      expect(result[0].data_points).toEqual([1, 2]);
      expect(result[1].name).toBe('array[1]');
      expect(result[1].data_points).toEqual([10, 20]);
    });

    it('should flatten object features', () => {
      const features = [{
        name: 'obj',
        type: 'offset',
        data_points: [{ x: 1, y: 10 }, { x: 2, y: 20 }]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(2);
      // Object keys are sorted in the implementation
      expect(result[0].name).toBe('obj.x');
      expect(result[1].name).toBe('obj.y');
      expect(result[0].data_points).toEqual([1, 2]);
      expect(result[1].data_points).toEqual([10, 20]);
    });

    it('should handle deeply nested structures', () => {
      const features = [{
        name: 'nested',
        type: 'custom',
        data_points: [
          { points: [{ val: 1 }, { val: 2 }] },
          { points: [{ val: 3 }, { val: 4 }] }
        ]
      }];
      const result = (component as any).flattenFeatures(features);
      // nested.points[0].val, nested.points[1].val
      expect(result.length).toBe(2);
      expect(result[0].name).toBe('nested.points[0].val');
      expect(result[0].data_points).toEqual([1, 3]);
      expect(result[1].name).toBe('nested.points[1].val');
      expect(result[1].data_points).toEqual([2, 4]);
    });

    it('should handle mixed data points by using first valid object for structure', () => {
      const features = [{
        name: 'mixed',
        type: 'float[]',
        data_points: [undefined, [1, 2], [3, 4]]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(2);
      expect(result[0].name).toBe('mixed[0]');
      expect(result[0].data_points).toEqual([undefined, 1, 3]);
    });

    it('should preserve features with empty objects or arrays', () => {
      const features = [
        { name: 'emptyObj', type: 'object', data_points: [{}, {}] },
        { name: 'emptyArr', type: 'array', data_points: [[], []] }
      ];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(2);
      expect(result[0].name).toBe('emptyObj');
      expect(result[1].name).toBe('emptyArr');
    });

    it('should flatten features even if the first object is empty', () => {
      const features = [{
        name: 'leadingEmpty',
        type: 'object',
        data_points: [{}, { x: 1 }]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(1);
      expect(result[0].name).toBe('leadingEmpty.x');
      expect(result[0].data_points).toEqual([undefined, 1]);
    });

    it('should handle not_found and primitives safely during flattening', () => {
      const features = [{
        name: 'safe',
        type: 'mixed',
        data_points: [
          { x: 1 },
          { type: 'not_found' },
          'string_primitive'
        ]
      }];
      const result = (component as any).flattenFeatures(features);
      expect(result.length).toBe(1);
      expect(result[0].name).toBe('safe.x');
      // Should be [1, undefined, undefined] - NOT [1, undefined, undefined]
      // Actually {type: 'not_found'}.x is undefined, but 'string_primitive'.x is also undefined
      // If we used p?.[key], then 'string'.type might return something if we flattened by type
      expect(result[0].data_points).toEqual([1, undefined, undefined]);
    });
  });
});

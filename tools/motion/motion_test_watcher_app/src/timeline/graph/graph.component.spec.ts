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

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GraphComponent } from './graph.component';
import { PreviewService } from '../../service/preview.service';
import { BehaviorSubject } from 'rxjs';
import { SimpleChange } from '@angular/core';
import { MotionGoldenData } from '../../model/golden';

describe('GraphComponent', () => {
  let component: GraphComponent;
  let fixture: ComponentFixture<GraphComponent>;
  let mockPreviewService: Partial<PreviewService>;

  beforeEach(async () => {
    mockPreviewService = {
      currentFrameFromView$: new BehaviorSubject<number | null>(0),
      rawCurrentFrameFromView$: new BehaviorSubject<string | number | null>(0),
      showMarker$: new BehaviorSubject<boolean>(true),
      frameCount$: new BehaviorSubject<Array<string | number> | null>(null),
      hoverFrame$: new BehaviorSubject<string | number | null>(null),
      requestSeek: jasmine.createSpy('requestSeek'),
      setCurrentFrameFromView: jasmine.createSpy('setCurrentFrameFromView'),
      setHoverFrame: jasmine.createSpy('setHoverFrame')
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

  it('should render data points correctly through MotionDataProcessor', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0, 16, 32],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: [10, 20, 30] }
      ]
    };

    const mockExpected: MotionGoldenData = {
      frame_ids: [0, 16, 32],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: [10, 15, 20] }
      ]
    };

    component.actualData = mockActual;
    component.expectedData = mockExpected;
    component.featureName = 'test-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      expectedData: new SimpleChange(null, mockExpected, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const data = component.data;
    expect(data.length).toBe(3);
    expect(data[0].actualValue).toBe(10);
    expect(data[1].expectedValue).toBe(15);
  });

  it('should handle categorical data points correctly', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0, 16],
      features: [
        { name: 'state-feature', type: 'categorical', data_points: ['idle', 'running'] }
      ]
    };

    component.actualData = mockActual;
    component.featureName = 'state-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      featureName: new SimpleChange(null, 'state-feature', true)
    });

    const renderer = (component as any).renderer;
    expect(renderer).toBeDefined();
    expect((renderer as any).config.categoricalValues).toEqual(['idle', 'running']);
  });

  it('should handle NaN values gracefully without crashing', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0, 16],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: [NaN, 20] }
      ]
    };

    const mockExpected: MotionGoldenData = {
      frame_ids: [0, 16],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: [10, 'NaN'] }
      ]
    };

    component.actualData = mockActual;
    component.expectedData = mockExpected;
    component.featureName = 'test-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      expectedData: new SimpleChange(null, mockExpected, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const renderer = (component as any).renderer;
    expect(renderer).toBeDefined();
    expect((renderer as any).config.categoricalValues).toBeUndefined();
  });

  it('should parse string-represented numbers correctly', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: ['10.5'] }
      ]
    };

    const mockExpected: MotionGoldenData = {
      frame_ids: [0],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: ['5.2'] }
      ]
    };

    component.actualData = mockActual;
    component.expectedData = mockExpected;
    component.featureName = 'test-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      expectedData: new SimpleChange(null, mockExpected, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const renderer = (component as any).renderer;
    expect(renderer).toBeDefined();
    expect((renderer as any).config.categoricalValues).toBeUndefined();
    expect((renderer as any).config.maxValue).toBeGreaterThanOrEqual(10.5);
  });

  it('should treat boolean values as numeric 1 and 0 instead of categories', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0],
      features: [
        { name: 'bool-feature', type: 'boolean', data_points: [true] }
      ]
    };

    const mockExpected: MotionGoldenData = {
      frame_ids: [0],
      features: [
        { name: 'bool-feature', type: 'boolean', data_points: [false] }
      ]
    };

    component.actualData = mockActual;
    component.expectedData = mockExpected;
    component.featureName = 'bool-feature';

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      expectedData: new SimpleChange(null, mockExpected, true),
      featureName: new SimpleChange(null, 'bool-feature', true)
    });

    const renderer = (component as any).renderer;
    expect(renderer).toBeDefined();
    expect((renderer as any).config.categoricalValues).toBeUndefined();
    expect((renderer as any).config.minValue).toBe(0);
    expect((renderer as any).config.maxValue).toBe(1);
  });

  it('should dynamically update renderer config on isExpanded changes without calling initRenderer again', () => {
    const mockActual: MotionGoldenData = {
      frame_ids: [0],
      features: [
        { name: 'test-feature', type: 'numeric', data_points: [10] }
      ]
    };

    component.actualData = mockActual;
    component.featureName = 'test-feature';
    component.isExpanded = false;

    component.ngOnChanges({
      actualData: new SimpleChange(null, mockActual, true),
      featureName: new SimpleChange(null, 'test-feature', true)
    });

    const initRendererSpy = spyOn(component as any, 'initRenderer').and.callThrough();
    const updateConfigSpy = spyOn((component as any).renderer, 'updateConfig').and.callThrough();

    component.isExpanded = true;
    component.ngOnChanges({
      isExpanded: new SimpleChange(false, true, false)
    });

    // Should NOT call initRenderer again (high-performance layout-only change optimization!)
    expect(initRendererSpy).not.toHaveBeenCalled();
    // Should successfully call updateConfig on the renderer
    expect(updateConfigSpy).toHaveBeenCalled();
  });
});

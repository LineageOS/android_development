import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TimelineComponent } from './timeline.component';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ACCESS_TOKEN, SERVICE_PORT } from '../service/goldens.service';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('TimelineComponent', () => {
  let component: TimelineComponent;
  let fixture: ComponentFixture<TimelineComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TimelineComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [
        { provide: ACCESS_TOKEN, useValue: 'mock-token' },
        { provide: SERVICE_PORT, useValue: '8080' },
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(TimelineComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

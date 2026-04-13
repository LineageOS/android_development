import { TestBed } from '@angular/core/testing';
import { AppComponent } from './app.component';
import { GoldensService } from '../service/goldens.service';
import { ProgressTracker } from '../util/progress';
import { MatDialog } from '@angular/material/dialog';
import { ErrorService } from '../service/error.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { PreviewService } from '../service/preview.service';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent, HttpClientTestingModule, NoopAnimationsModule],
      providers: [
        { provide: GoldensService, useValue: {} },
        { provide: ProgressTracker, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: ErrorService, useValue: { error$: of() } },
        { provide: MatSnackBar, useValue: {} },
        { provide: PreviewService, useValue: { showMarker$: of() } },
      ]
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });
});

import { of } from 'rxjs';

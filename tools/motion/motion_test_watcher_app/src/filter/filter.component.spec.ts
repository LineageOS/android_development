import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { FilterComponent, SelectOption } from './filter.component';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { SnackbarService } from '../service/snackbar.service';
import { FilterService } from '../service/filter.service';
import { BehaviorSubject, of } from 'rxjs';

describe('FilterComponent', () => {
  let component: FilterComponent;
  let fixture: ComponentFixture<FilterComponent>;
  let mockFilterService: {
    motionData$: BehaviorSubject<SelectOption[]>;
    selectedOptions$: BehaviorSubject<SelectOption[]>;
    getSelectedOptions: () => SelectOption[];
  };
  let mockDialogRef: Partial<MatDialogRef<FilterComponent>>;

  beforeEach(async () => {
    mockFilterService = {
      motionData$: new BehaviorSubject<SelectOption[]>([]),
      selectedOptions$: new BehaviorSubject<SelectOption[]>([]),
      getSelectedOptions: function() { return this.selectedOptions$.getValue(); }
    };

    mockDialogRef = {
      backdropClick: () => of()
    };

    await TestBed.configureTestingModule({
      imports: [FilterComponent, NoopAnimationsModule],
      providers: [
        { provide: MatDialogRef, useValue: mockDialogRef },
        // TimelineComponent does not pass data, so we provide null to mimic real usage
        { provide: MAT_DIALOG_DATA, useValue: null },
        { provide: SnackbarService, useValue: { showError: () => {} } },
        { provide: FilterService, useValue: mockFilterService }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(FilterComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('should restore "Select Failing" option if it was the last globally saved filter', () => {
    const options: SelectOption[] = [
      { id: 1, name: 'Feature A', selected: false, passing: true },
      { id: 2, name: 'Feature B', selected: false, passing: false }
    ];
    mockFilterService.motionData$.next(options);

    // Simulate that the last applied filter was the special "Failing features" dummy option
    mockFilterService.selectedOptions$.next([
      { id: -1, name: 'Failing features', selected: true, passing: false }
    ]);

    fixture.detectChanges(); // triggers ngOnInit

    // verify that the dummy option was correctly restored into selectedItems
    expect(component.selectedItems.length).toBe(1);
    expect(component.selectedItems[0].id).toBe(-1);
    expect(component.selectedItems[0].name).toBe('Failing features');
  });
});

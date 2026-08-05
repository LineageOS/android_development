import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import {
  MotionGolden,
  MotionGoldenData,
  DataSource,
} from '../model/golden';
import { GoldensService } from '../service/goldens.service';
import { PreviewService } from '../service/preview.service';
import { NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { GraphComponent } from './graph/graph.component';
import { MatDialogModule } from '@angular/material/dialog';
import { MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FilterComponent, SelectOption } from '../filter/filter.component';
import { FilterService } from '../service/filter.service';
import { Subscription } from 'rxjs';
import { TestModes } from '../model/test_mode';
import { GoldenActionService } from '../service/golden-action.service';
import { MotionDataProcessor, GraphDataPoint } from '../lib/graph-renderer';

@Component({
  selector: 'app-timeline',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    GraphComponent,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTooltipModule
  ],
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.css',
})
export class TimelineComponent implements OnChanges {
  @Input() public selectedGolden: MotionGolden | null = null;
  @Input() public showTestList: boolean = false;
  @Input() public testMode: string = "";

  public loading: boolean = false;
  public featureNames: string[] = [];
  public visibleFeatureNames: string[] = [];
  public alignedData: Map<string, GraphDataPoint[]> = new Map();
  public expandedGraphIdx: number = -1;
  public availableOptions: SelectOption[] = [];
  public displayedData: SelectOption[] = [];

  private receivedSelectedOptions: SelectOption[] = [];
  private selectedOptionsSubscription: Subscription | undefined;

  constructor(
    private readonly goldenService: GoldensService,
    private readonly goldenActionService: GoldenActionService,
    private readonly previewService: PreviewService,
    private readonly dialog: MatDialog,
    private readonly filterService: FilterService
  ) { }

  public ngOnInit(): void {
    this.selectedOptionsSubscription = this.filterService.selectedOptions$
      .subscribe((options: SelectOption[]) => {
        this.receivedSelectedOptions = options;
        this.applyReceivedFilter(this.receivedSelectedOptions);
      });
  }

  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedGolden']) {
      this.expandedGraphIdx = -1;
      this.featureNames = [];
      this.visibleFeatureNames = [];
      this.alignedData = new Map();
      this.filterService.clearSelectedOptions();

      const golden = this.selectedGolden;
      if (!golden) return;

      const hasData = golden && golden.actualData && golden.actualData.features && golden.actualData.features.length > 0;

      if (hasData ||
          golden?.dataSource === DataSource.GERRIT ||
          golden?.dataSource === DataSource.CODESEARCH ||
          golden?.dataSource === DataSource.USER) {
        this.updatePageFromData(
          golden!.actualData,
          golden!.expectedData
        );
      } else {
        this.updatePage();
      }
    }
  }

  public toggleGraph(name: string): void {
    const index = this.featureNames.indexOf(name);
    if (index !== -1 && index !== this.expandedGraphIdx) {
      this.expandedGraphIdx = index;
    } else {
      this.expandedGraphIdx = -1;
    }
  }

  public onNext(): void {
    if (this.featureNames.length === 0) return;
    this.expandedGraphIdx = (this.expandedGraphIdx + 1) % this.featureNames.length;
  }

  public onPrevious(): void {
    if (this.featureNames.length === 0) return;
    this.expandedGraphIdx =
      (this.expandedGraphIdx - 1 + this.featureNames.length) % this.featureNames.length;
  }

  public updateGolden(): void {
    if (!this.selectedGolden) return;
    this.goldenActionService.updateGolden(this.selectedGolden).subscribe();
  }

  public getSelectedFeatureName(): string | undefined {
    return this.featureNames[this.expandedGraphIdx];
  }

  public getFeatureData(name: string): GraphDataPoint[] {
    return this.alignedData.get(name) ?? [];
  }

  public openFilter(): void {
    this.dialog.open(FilterComponent, {
      panelClass: ['w-1/2', 'h-1/2', 'rounded-none', 'shadow-lg']
    })
  }

  public shouldDisplayGraph(featureName: string): boolean {
    if (this.receivedSelectedOptions.length === 0) {
      return true;
    }
    const isFilteringByFailing = this.receivedSelectedOptions.length === 1 && this.receivedSelectedOptions[0].name === "Failing features";
    if (isFilteringByFailing) {
      return this.availableOptions.some((option) => option.name === featureName && !option.passing);
    }
    return this.receivedSelectedOptions.some(selectedOption =>
      selectedOption.name === featureName
    )
  }

  public get showUpdateButton(): boolean {
    return this.testMode !== TestModes.GERRIT
      && this.testMode !== TestModes.CODESEARCH
      && this.testMode !== TestModes.USER;
  }

  private applyReceivedFilter(options: SelectOption[]): void {
    this.displayedData = [...options];
    this.updateVisibleFeatures();
  }

  private updateVisibleFeatures(): void {
    this.visibleFeatureNames = this.featureNames.filter(name => this.shouldDisplayGraph(name));
  }

  private updatePage(): void {
    if (!this.selectedGolden) return;
    this.loading = true;

    const observables: any[] = [
      this.goldenService.getActualGoldenData(this.selectedGolden)
    ];

    if (this.selectedGolden.expectedUrl) {
      observables.push(this.goldenService.getExpectedGoldenData(this.selectedGolden));
    } else {
      observables.push(of({}));
    }

    forkJoin(observables).subscribe({
      next: (results: any[]) => {
        const actualData = results[0];
        const expectedData = results.length > 1 ? results[1] : undefined;
        this.loading = false;
        this.updatePageFromData(actualData, expectedData)
      },
      error: () => {
        this.loading = false;
        this.featureNames = [];
        this.alignedData = new Map();
      },
    });
  }

  private updatePageFromData(actualData: MotionGoldenData, expectedData: MotionGoldenData): void {
    if (actualData && actualData.frame_ids) {
      this.previewService.updateFrames(actualData.frame_ids)
    } else if (expectedData && expectedData.frame_ids) {
      this.previewService.updateFrames(expectedData.frame_ids)
    }

    this.previewService.setCurrentFrameFromView(0);

    const processed = MotionDataProcessor.process(actualData as any, expectedData as any);
    this.featureNames = processed.featureNames;
    this.alignedData = processed.alignedData;
    this.updateVisibleFeatures();

    this.populateFeatureOptions();
  }

  private arePointsEqual(points: GraphDataPoint[]): boolean {
    return points.every(p => {
        if (p.actualValue === p.expectedValue) return true;
        if (typeof p.actualValue === 'number' && typeof p.expectedValue === 'number') {
            if (Number.isNaN(p.actualValue) && Number.isNaN(p.expectedValue)) return true;
            return Math.abs(p.actualValue - p.expectedValue) < 1e-6;
        }
        return false;
    });
  }

  private populateFeatureOptions(): void {
    this.availableOptions = [];
    let nextId = 1;
    this.featureNames.forEach((name) => {
      const data = this.getFeatureData(name);
      const isFeaturePassing = this.arePointsEqual(data);
      this.availableOptions.push({
        id: nextId++,
        name: name,
        selected: true,
        passing: isFeaturePassing
      });
    });
    this.displayedData = [...this.availableOptions];
    this.filterService.sendSelectOption(this.availableOptions);
  }
}

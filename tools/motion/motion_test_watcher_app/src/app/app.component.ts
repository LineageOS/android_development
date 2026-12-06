import { ProgressTracker } from './../util/progress';
import { GoldensService } from './../service/goldens.service';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DoCheck,
  ElementRef, HostListener, OnDestroy, OnInit, signal, ViewChild, inject
} from '@angular/core';
import { MatToolbarModule } from '@angular/material/toolbar';
import { TestListComponent } from '../test-list/test-list.component';
import { PreviewComponent } from '../preview/preview.component';
import { TimelineComponent } from '../timeline/timeline.component';
import { GerritLinkPair, MotionGolden, PresubmitTest, PresubmitTestResponse, DataSource, MotionGoldenData } from '../model/golden';
import { TestResult } from '../model/enums';
import { finalize, Subscription } from 'rxjs';
import { Location, NgIf, NgStyle } from '@angular/common';
import {
  trigger,
  state,
  style,
  animate,
  transition,
  AnimationEvent
} from '@angular/animations';

import { DialogContentComponent } from '../dialog/dialog.component';
import { UserJsonDialogComponent } from '../dialog/user-json-dialog.component';
import { MatButton, MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { TestModeComponent } from '../testMode/test-mode.component';
import { PreviewService } from '../service/preview.service';
import { ErrorService } from '../service/error.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TestModes } from '../model/test_mode';
import { toAppError } from '../model/error';
import { DIVIDER_HEIGHT, MIN_PANEL_HEIGHT, MIN_PANEL_WIDTH } from '../model/constants';
import { AnimationEventPhasename, AnimationEventTime } from '../model/constants';
import { TestListPanelDimensionsFactor, VideoPanelDimensionsFactor } from '../model/constants';
import { DemoComponent } from './demo/demo.component';

@Component({
  selector: 'app-root',
  imports: [
    MatToolbarModule,
    TestListComponent,
    PreviewComponent,
    TimelineComponent,
    NgIf,
    MatButton,
    MatProgressSpinnerModule,
    MatIconModule,
    MatMenuModule,
    MatButtonModule,
    TestModeComponent,
    MatTooltipModule,
    DemoComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css',
  animations: [
    trigger('sidebarMenuAnimation', [
      state('void', style({
        width: '0',
        opacity: 0,
        overflow: 'hidden'
      })),
      transition(':enter', [
        style({ width: '0', opacity: 0 }),
        animate(`${AnimationEventTime.ENTRY_TIME}ms ease-out`, style({ width: '*', opacity: 1 }))
      ]),
      transition(':leave', [
        style({ width: '*', opacity: 1 }),
        animate('250ms ease-in', style({ width: '0', opacity: 0 }))
      ])
    ]),

    trigger('collapseAnimation', [
      state('void', style({
        height: '0',
        opacity: 0,
        overflow: 'hidden'
      })),

      state('*', style({
        height: '*',
        opacity: 1,
        overflow: 'hidden'
      })),

      transition(':enter', [
        animate(`${AnimationEventTime.ENTRY_TIME}ms ease-out`)
      ]),

      transition(':leave', [
        animate('300ms ease-in')
      ])
    ]),
    trigger('timelineHeightChange', [
      state('true', style({ height: 'calc(66.6666% - 16px)' })),
      state('false', style({ height: '100%' })),
      transition('true <=> false', [
        animate('300ms ease-in-out')
      ])
    ])
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent implements DoCheck, OnInit, OnDestroy {
  constructor(
    private goldenService: GoldensService,
    private progressTracker: ProgressTracker,
    public dialog: MatDialog,
    private errorService: ErrorService,
    private snackBar: MatSnackBar,
    private previewService: PreviewService,
    private cdr: ChangeDetectorRef,
  ) { }

  private errorSubscription!: Subscription;

  @ViewChild('appContainer') appContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('testDisplayPanelContainer') testDisplayPanelContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('testListPanel') testListPanel!: ElementRef<HTMLDivElement>;
  @ViewChild('videoPanel') videoPanel!: ElementRef<HTMLDivElement>;

  onAnimationDone(event: AnimationEvent) {
    if (event.phaseName === AnimationEventPhasename.DONE
      && event.totalTime === AnimationEventTime.ENTRY_TIME) { // when the animation ended
      if (this.testListPanel && this.testListPanel.nativeElement) { // for entry animation
        const containerWidth = this.appContainer.nativeElement.offsetWidth;
        this.testListPanelWidth.set(
          containerWidth * TestListPanelDimensionsFactor.DEFAULT_WIDTH
        );
      }
      if (this.videoPanel && this.videoPanel.nativeElement) { // for entry animation
        const containerHeight = this.testDisplayPanelContainer.nativeElement.offsetHeight;
        this.videoPanelHeight.set(
          containerHeight * VideoPanelDimensionsFactor.DEFAULT_HEIGHT
        );
      }
    }
  }

  // State for Horizontal Resizing
  private initialMouseX = signal(0);
  private initialTestListPanelWidth = signal(0);
  private isVerticalResizing = signal(false);
  private testListContainer = signal(0);
  public testListPanelWidth = signal(0); // reactive state variable to set initial width.

  //State for Vertical Resizing
  private initialMouseY = signal(0);
  private initialVideoPanelHeight = signal(0);
  private isHorizontalResizing = signal(false);
  private videoPanelContainer = signal(0);
  public videoPanelHeight = signal(0); // reactive state variable to set initial height.

  graphPanelHeight(): number {
    const totalHeight = this.testDisplayPanelContainer?.nativeElement?.offsetHeight || 0;
    const remainingHeight = totalHeight - this.videoPanelHeight() - DIVIDER_HEIGHT;
    return Math.max(remainingHeight, MIN_PANEL_HEIGHT);
  };

  testDisplayPanelWidth(): number {
    const containerWidth = this.appContainer?.nativeElement.offsetWidth || 0;
    return Math.max(containerWidth - this.testListPanelWidth(), MIN_PANEL_WIDTH);
  }

  isNullOrEmpty(obj: any): Boolean {
    return (obj == null || obj.length == 0)
  }
  testModes: string[] = []

  switchMode(mode: string) {
    this.showLoaderBar()
    this.resetVariables()
    this.testMode = mode
    const response = this.goldenService.switchMode(mode)
      .pipe(finalize(() => this.hideLoaderBar()))

    if (mode === TestModes.PRESUBMIT) {
      response.subscribe({
        next: (fetchedPresubmitTests) => {
          this.presubmitTests = fetchedPresubmitTests as PresubmitTest[];
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.showErrorAlert(err);
        }
      });
    } else {
      response.subscribe({
        next: (goldens) => {
          this.goldens = goldens as MotionGolden[];
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.showErrorAlert(err);
        }
      });
    }
  }

  resetVariables(): void {
    this.goldens = []
    this.selectedGolden = null
    this.presubmitTests = []
    this.selectedPresubmitTest = null
  }

  openDialog(): void {
    const dialogRef = this.dialog.open(DialogContentComponent, {
      maxWidth: '55vw'
    });

    dialogRef.afterClosed().subscribe(invocationID => {
      if (invocationID) {
        this.resetVariables()
        this.testMode = TestModes.PRESUBMIT;
        this.showLoaderBar()
        this.loadPresubmitTests(invocationID);
      }
    });
  }

  private loadPresubmitTests(invocationID: string, pageToken?: string): void {
    if (this.testMode !== TestModes.PRESUBMIT) {
      this.isMoreLoading = false;
      return;
    }

    this.isMoreLoading = true;
    this.goldenService.getPresubmitTestArtifacts(invocationID, pageToken)
      .pipe(finalize(() => {
        if (!pageToken) this.hideLoaderBar();
      }))
      .subscribe({
        next: (response) => {
          if (this.testMode !== TestModes.PRESUBMIT) {
            this.isMoreLoading = false;
            return;
          }
          this.handlePresubmitIncrementalSuccess(response);
          if (response.nextPageToken) {
            // "Long poll" - call again for next page
            this.loadPresubmitTests(invocationID, response.nextPageToken);
          } else {
            this.isMoreLoading = false;
          }
        },
        error: (err) => {
          this.isMoreLoading = false;
          this.showErrorAlert(err)
        }
      });
  }

  private handlePresubmitIncrementalSuccess(response: PresubmitTestResponse): void {
    const index = this.testModes.indexOf(TestModes.PRESUBMIT)
    if (this.isNullOrEmpty(response.tests) && this.isNullOrEmpty(this.presubmitTests)) {
      console.log("No artifacts found")
      // Only show error if we haven't found anything yet
      if (!response.nextPageToken) {
          this.snackBar.open("No artifacts found", 'Dismiss', {
            duration: 3000,
            horizontalPosition: 'center',
            verticalPosition: 'top'
          });
      }
      if (index > -1 && this.isNullOrEmpty(this.presubmitTests)) {
        this.testModes.splice(index, 1)
      }
    } else {
      if (index == -1) {
        this.testModes.push(TestModes.PRESUBMIT)
      }
    }

    // Append tests
    this.presubmitTests = [...this.presubmitTests, ...response.tests];
    this.testMode = TestModes.PRESUBMIT;
    this.cdr.detectChanges();
  }

  private processCodesearchUrl(url: any) {
    this.testMode = TestModes.CODESEARCH
    this.resetVariables();
    this.selectedGolden = null;
    console.log("showing loader")
    this.showLoaderBar();
    this.cdr.detectChanges();
    this.goldenService.fetchCodeSearchGoldens(url)
      .pipe(finalize(() => this.hideLoaderBar()))
      .subscribe({
        next: (goldens) => {
          console.log('AppComponent: Fetched CodeSearch goldens:', goldens);
          this.goldens = goldens;
          if (this.goldens.length > 0) {
            this.selectedGolden = this.goldens[0];
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error('AppComponent: Error fetching CodeSearch goldens:', err);
          this.snackBar.open('Error fetching CodeSearch goldens', 'Dismiss', { duration: 3000 });
        }
      });
  }

  openUserJsonDialog(): void {
    const dialogRef = this.dialog.open(UserJsonDialogComponent, {
      width: '90vw',
      height: '90vh',
      maxWidth: '95vw',
      maxHeight: '95vh'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && (result.jsonLeft || result.jsonRight)) {
        let jsonDataLeft!: MotionGoldenData;
        let jsonDataRight!: MotionGoldenData;

        if (result.jsonLeft && result.jsonRight) {
          jsonDataLeft = result.jsonLeft;
          jsonDataRight = result.jsonRight;
        }
        else if (result.jsonLeft) {
          jsonDataLeft = jsonDataRight = result.jsonLeft;
        }
        else if (result.jsonRight) {
          jsonDataLeft = jsonDataRight = result.jsonRight;
        }

        const goldenName = result.name || `User Content ${new Date().toLocaleString()}`;
        const userGolden: MotionGolden = {
          id: goldenName,
          label: goldenName,
          testMethodName: goldenName,
          testClassName: 'User',
          testTime: new Date().toISOString(),
          result: TestResult.Passed,
          dataSource: DataSource.USER,
          actualData: jsonDataLeft,
          expectedData: jsonDataRight,
          actualUrl: '',
          expectedUrl: '',
          goldenRepoPath: '',
          videoUrl: undefined,
          goldenName: goldenName
        };

        this.goldens = [userGolden];
        this.testMode = TestModes.USER;
        this.selectedGolden = userGolden;
        console.log('AppComponent: Loaded User JSON golden:', userGolden);
      }
    });
  }

  clearAll(): void {
    this.resetVariables();
    this.testMode = "";
    const index = this.testModes.indexOf(TestModes.PRESUBMIT);
    if (index > -1) {
      this.testModes.splice(index, 1);
    }
    this.snackBar.open('Cleared all data', 'Dismiss', { duration: 2000 });
  }

  showProgress = false;
  testMode: string = "";
  showLoader = false;
  goldens: MotionGolden[] = [];
  presubmitTests: PresubmitTest[] = [];
  selectedPresubmitTest: PresubmitTest | null = null;
  private _selectedGolden: MotionGolden | null = null;
  get selectedGolden(): MotionGolden | null {
    return this._selectedGolden;
  }
  set selectedGolden(golden: MotionGolden | null) {
    this._selectedGolden = golden;
    this.previewService.setShowMarker(this.showPreviewComponent && this.isVideoPresent);
  }
  showTestList: boolean = true;
  showCheckBoxes: boolean = false;
  showPreviewComponent: boolean = true;
  isRefreshing: boolean = false;
  isMoreLoading: boolean = false;

  private readonly locationService = inject(Location);
  public isDemoMode = signal(this.locationService.path().includes('/demo') || window.location.pathname.endsWith('/demo'));

  get isVideoPresent(): boolean {
    return this.selectedGolden?.videoUrl != null;
  }

  toggleTestListVisibility() {
    this.showTestList = !this.showTestList;
  }

  showErrorAlert(err: unknown) {
    const appError = toAppError(err);
    this.snackBar.open(`Some error occurred: ${appError.message}`, 'Dismiss', {
      duration: appError.displayDuration || 5000,
      horizontalPosition: 'center',
      verticalPosition: 'bottom'
    });
  }
  showLoaderBar(): void {
    this.showLoader = true;
  }

  hideLoaderBar(): void {
    this.showLoader = false;
  }


  ngDoCheck(): void {
    this.showProgress = this.progressTracker.isActive;
  }

  ngOnInit(): void {
    if (this.isDemoMode()) return;

    this.addGerritMainChangelistDataListener();
    this.subscribeToErrorService();
    this.checkCodesearchLink()
    this.checkGerritLinks()
    this.goldenService.getTestModes().subscribe({
      next: (modes) => {
        this.testModes = [...new Set([...this.testModes, ...modes])];
        if (this.testModes.length > 0 && this.testModes[0]
          && this.testModes[0] !== TestModes.GERRIT && this.testMode !== TestModes.CODESEARCH) { //set First TestMode As Default Mode
          // if it is not Gerrit or CS
          this.switchMode(this.testModes[0])
        }
      },
      error: (err) => {
        console.error('Failed to get test modes:', err);
        this.showErrorAlert(err);
      }
    })
  }

  private checkCodesearchLink() {
    const searchParams = new URLSearchParams(window.location.search);
    const csLink = searchParams.get('csLink') ?? ""
    if (csLink) {
      this.processCodesearchUrl(csLink)
    }
  }

  private checkGerritLinks() {
    const searchParams = new URLSearchParams(window.location.search);
    const leftLink = searchParams.get('leftLink') ?? ""
    const rightLink = searchParams.get('rightLink') ?? ""
    if (leftLink || rightLink) {
      this.fetchGerritData(leftLink, rightLink)
    } else {
      console.log("GERRIT: left and right is null")
    }
  }

  private subscribeToErrorService() {
    this.errorSubscription = this.errorService.error$.subscribe(error => {
      const config: any = {
        horizontalPosition: 'left',
        verticalPosition: 'bottom',
      };
      if (error.displayDuration != null) {
        config.duration = error.displayDuration;
      }
      this.snackBar.open(error.message, undefined, config);
    });
  }

  onVerticalMouseDown(event: MouseEvent) {
    this.isVerticalResizing.set(true);
    this.initialMouseX.set(event.clientX);
    this.initialTestListPanelWidth.set(this.testListPanelWidth());
    const containerRect = this.appContainer.nativeElement.getBoundingClientRect();
    this.testListContainer.set(containerRect.left);
    event.preventDefault();
  }

  onHorizontalMouseDown(event: MouseEvent) {
    this.isHorizontalResizing.set(true);
    this.initialMouseY.set(event.clientY);
    this.initialVideoPanelHeight.set(this.videoPanelHeight());
    const containerRect = this.testDisplayPanelContainer.nativeElement.getBoundingClientRect();
    this.videoPanelContainer.set(containerRect.top);
    event.preventDefault();
  }

  @HostListener('document:mousemove', ['$event'])
  onMouseMove(event: MouseEvent) {
    if (this.isVerticalResizing()) {
      const deltaX = event.clientX - this.initialMouseX();
      const newWidth = this.initialTestListPanelWidth() + deltaX;
      const minW = this.appContainer
        .nativeElement.offsetWidth * TestListPanelDimensionsFactor.MIN_WIDTH;
      const maxW = this.appContainer
        .nativeElement.offsetWidth * TestListPanelDimensionsFactor.MAX_WIDTH;
      const constrainedWidth = Math.min(Math.max(newWidth, minW), maxW);
      this.testListPanelWidth.set(constrainedWidth);
    } else if (this.isHorizontalResizing()) {
      const deltaY = event.clientY - this.initialMouseY();
      const newHeight = this.initialVideoPanelHeight() + deltaY;
      const minH = this.testDisplayPanelContainer
        .nativeElement.offsetHeight * VideoPanelDimensionsFactor.MIN_HEIGHT;
      const maxH = this.testDisplayPanelContainer
        .nativeElement.offsetHeight * VideoPanelDimensionsFactor.MAX_HEIGHT;
      const constrainedHeight = Math.min(Math.max(newHeight, minH), maxH);
      this.videoPanelHeight.set(constrainedHeight);
    }
  }

  @HostListener('document:mouseup')
  onMouseUp() {
    this.isVerticalResizing.set(false);
    this.isHorizontalResizing.set(false);
  }

  private addGerritMainChangelistDataListener() {
    window.addEventListener("message", (event) => {
      if (event.origin !== window.location.origin) {
        return;
      }

      if (event.data && event.data.type === "FROM_CONTENT_SCRIPT") {
        console.log("Received dat via postMessage from gerrit extension content script:", event.data);

        const linkPairs: GerritLinkPair[] = event.data.payload as GerritLinkPair[];
        this.fetchMultipleJsonsFromGerrit(linkPairs);

      }
    });
  }

  fetchMultipleJsonsFromGerrit(linkPairs: GerritLinkPair[]) {
    this.testMode = TestModes.GERRIT
    this.goldens = []
    this.selectedGolden = null;
    this.showLoaderBar()
    this.cdr.detectChanges();
    this.goldenService.fetchGerritGoldens(linkPairs)
      .pipe(finalize(() => this.hideLoaderBar()))
      .subscribe({
        next: (goldens) => {
          this.goldens = goldens as MotionGolden[];
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.showErrorAlert(err);
        }
      })
    if (!this.testModes.includes(TestModes.GERRIT)) {
      this.testModes.push(TestModes.GERRIT);
    }

  }

  fetchGerritData(leftLink: string, rightLink: string) {
    this.testMode = TestModes.GERRIT
    this.goldens = [];
    this.selectedGolden = null;
    this.showLoaderBar()
    this.cdr.detectChanges();
    this.goldenService
      .getGerritData(leftLink, rightLink)
      .pipe(finalize(() => this.hideLoaderBar()))
      .subscribe({
        next: (goldens) => {
          this.goldens = goldens;
          if (this.goldens.length > 0) {
            this.selectedGolden = this.goldens[0];
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.showErrorAlert(err);
        }
      })
    if (!this.testModes.includes(TestModes.GERRIT)) {
      this.testModes.push(TestModes.GERRIT);
    }
  }

  refreshGoldens(clear: boolean): void {
    this.isRefreshing = true;
    this.progressTracker.beginProgress();
    this.goldenService
      .refreshGoldens(clear)
      .pipe(
        finalize(() => {
          this.isRefreshing = false;
          this.progressTracker.endProgress();
          if (!clear && this.selectedGolden) {
            const prevSelectedGolden = this.selectedGolden;
            this.selectedGolden = this.goldens.find(golden =>
              golden.id === prevSelectedGolden?.id && golden.testTime === prevSelectedGolden?.testTime
            ) ?? null;
          } else {
            this.selectedGolden = null;
          }
          this.cdr.detectChanges();
        })
      )
      .subscribe({
        next: (goldens) => {
          this.goldens = goldens;
          this.snackBar.open('Refresh successful!', 'Dismiss', {
            duration: 3000,
            horizontalPosition: 'center',
            verticalPosition: 'bottom',
            panelClass: ['snackbar-success']
          });
        },
        error: (err) => {
          this.showErrorAlert(err);
        }
      });
  }

  setSelectedPresubmitTest(presubmitTest: PresubmitTest): void {
    this.selectedPresubmitTest = presubmitTest;
    this.selectedGolden = null;
    this.showLoaderBar();
    this.cdr.detectChanges();
    this.goldenService.getPresubmitTestArtifactsForTestName(presubmitTest.testname)
      .pipe(finalize(() => this.hideLoaderBar())).subscribe({
        next: (fetchedGolden) => {
          this.selectedGolden = fetchedGolden
        },
        error: (err) => {
          this.goldens = [];
          this.selectedGolden = null;
          this.showErrorAlert(err)
        }
      })
  }

  toggleCheckBoxes(): void {
    this.showCheckBoxes = !this.showCheckBoxes;
  }
  openPreviewComponent(): void {
    this.showPreviewComponent = !this.showPreviewComponent;
    this.previewService.setShowMarker(this.showPreviewComponent && this.isVideoPresent);
  }
  ngOnDestroy() {
    if (this.errorSubscription) {
      this.errorSubscription.unsubscribe();
    }
  }
}

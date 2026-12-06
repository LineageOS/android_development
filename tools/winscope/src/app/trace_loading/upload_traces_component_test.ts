/*
 * Copyright (C) 2022 The Android Open Source Project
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

import {ClipboardModule} from '@angular/cdk/clipboard';
import {TestBed} from '@angular/core/testing';
import {MatCardModule} from '@angular/material/card';
import {MatCheckboxModule} from '@angular/material/checkbox';
import {MatIconModule} from '@angular/material/icon';
import {MatListModule} from '@angular/material/list';
import {MatProgressBarModule} from '@angular/material/progress-bar';
import {MatSnackBar, MatSnackBarModule} from '@angular/material/snack-bar';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {InMemoryStorage} from '@common/store/in_memory_storage';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {getFixtureFile} from '@common/testing/io_helpers';
import {TestFileReaderBuilder} from '@legacy_file_readers/testing/test_file_reader_builder';
import {TestLegacyFileReaderBuilder} from '@legacy_file_readers/testing/test_legacy_file_reader_builder';
import {ShowTraceUploadWarning} from '@trace_api/trace_events';
import {TraceFile} from '@trace_api/trace_file';
import {
  getReasonForNoTraceVisualization,
  TraceType,
} from '@trace_api/trace_type';
import {
  AppTraceViewRequest,
  AppTraceViewRequestHandled,
} from '@ui/shared/events/app_events';
import {ProgressUpdate} from '@ui/shared/progress_update';
import {Subject} from 'rxjs';

import {LoadProgressComponent} from './load_progress_component';
import {
  InfoBannerAction,
  UploadTracesComponent,
} from './upload_traces_component';

describe('UploadTracesComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  const uploadSelector = '.upload-btn';
  const clearAllSelector = '.clear-all-btn';
  const viewTracesSelector = '.load-btn';
  const removeTraceSelector = '.uploaded-files button';
  const warningBannerSelector = '.warning-banner';
  const warningMessageSelector = '.warn-message';
  const warningCloseButtonSelector = '.warning-banner button';
  const keepLegacySelector = '.keep-legacy-traces input';
  const traceFile = new TraceFile(new File([], ''));

  let component: UploadTracesComponent;
  let dom: DOMTestHelper<UploadTracesComponent>;
  let validSfFile: File;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        NoopAnimationsModule,
        MatCardModule,
        MatSnackBarModule,
        MatListModule,
        MatIconModule,
        MatProgressBarModule,
        MatTooltipModule,
        MatCheckboxModule,
        ClipboardModule,
        UploadTracesComponent,
        LoadProgressComponent,
      ],
      providers: [MatSnackBar],
    }).compileComponents();
    const fixture = TestBed.createComponent(UploadTracesComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('loadedFileReaders', []);
    dom.setComponentInput('storage', new InMemoryStorage());
    await dom.whenStable();
    validSfFile = await getFixtureFile(
      'traces/elapsed_timestamp/SurfaceFlinger.pb',
    );
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders the expected card title', () => {
    const titleSelector = '.title';
    const expectedTitle = 'Upload Traces';
    dom.get(titleSelector).checkText(expectedTitle);
  });

  it('handles file upload via drag and drop', async () => {
    const spy = spyOn(component.filesUploaded, 'emit');
    await dropFileAndGetTransferredFiles(false);
    expect(spy).not.toHaveBeenCalled();
    const files = await dropFileAndGetTransferredFiles();
    expect(spy).toHaveBeenCalledOnceWith(files);
  });

  it('handles file upload via upload button click', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const spy = spyOn(component.filesUploaded, 'emit');
    await addFileByClickAndGetTransferredFiles(false);
    expect(spy).not.toHaveBeenCalled();
    const files = await addFileByClickAndGetTransferredFiles();
    expect(spy).toHaveBeenCalledOnceWith(files);
  });

  it('displays only load progress bar on progress update (no existing files)', async () => {
    component.onProgressUpdate(undefined, undefined);
    await dom.whenStable();
    checkOnlyProgressBarShowing();

    component.onOperationFinished();
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();
    expect(dom.find('.drop-info')).toBeDefined();
  });

  it('displays only load progress bar on progress update (existing files)', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    component.onProgressUpdate(undefined, undefined);
    await dom.whenStable();
    checkOnlyProgressBarShowing();

    component.onOperationFinished();
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();
    expect(dom.find('.trace-actions-container')).toBeDefined();
    expect(dom.find('.uploaded-files')).toBeDefined();
  });

  it('shows progress bar with custom message', async () => {
    const customMessage = 'Updating';
    component.onProgressUpdate(customMessage, undefined);
    await dom.whenStable();
    checkOnlyProgressBarShowing(customMessage);
  });

  it('updates progress bar percentage only if sufficient time has passed', async () => {
    component.onProgressUpdate('', 10);
    await dom.whenStable();
    const progressBar = assertDefined(
      dom.findByDirective(LoadProgressComponent),
    );
    expect(progressBar.progressPercentage()).toBe(10);

    component.onProgressUpdate('', 20);
    await dom.whenStable();
    expect(progressBar.progressPercentage()).toBe(10);

    const now = Date.now();
    spyOn(Date, 'now').and.returnValue(now + 500);
    component.onProgressUpdate('', 20);
    await dom.whenStable();
    expect(progressBar.progressPercentage()).toBe(20);
  });

  it('can display uploaded traces', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    expect(dom.find('.uploaded-files')).toBeDefined();
    expect(dom.find('.trace-actions-container')).toBeDefined();
  });

  it('can remove trace', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER, TraceType.WINDOW_MANAGER]);
    const reader = component.loadedFileReaders()[0];
    const removeTrace = spyOn(component.removeTrace, 'emit');
    const operationFinished = spyOn(component, 'onOperationFinished');
    await dom.findAndClick(removeTraceSelector);

    expect(dom.find('.uploaded-files')).toBeDefined();
    expect(removeTrace).toHaveBeenCalledOnceWith(reader);
    expect(operationFinished).toHaveBeenCalled();
  });

  it('can clear all uploaded traces', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER, TraceType.WINDOW_MANAGER]);
    const operationFinished = spyOn(component, 'onOperationFinished');
    const removeAllTraces = spyOn(component.removeAllTraces, 'emit');
    await dom.findAndClick(clearAllSelector);

    expect(operationFinished).toHaveBeenCalledTimes(1);
    expect(removeAllTraces).toHaveBeenCalledTimes(1);
  });

  it('can emit view traces event', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const spy = spyOn(component.viewTracesButtonClick, 'emit');
    await dom.findAndClick(viewTracesSelector);
    expect(spy).toHaveBeenCalledWith(false);
  });

  it('can emit view traces event keeping legacy traces - with perfetto', async () => {
    await loadLegacyAndPerfettoFiles();
    await dom.findAndClick(keepLegacySelector);
    const spy = spyOn(component.viewTracesButtonClick, 'emit');
    await dom.findAndClick(viewTracesSelector);
    expect(spy).toHaveBeenCalledWith(true);
  });

  it('can emit view traces event discarding legacy traces - with perfetto', async () => {
    await loadLegacyAndPerfettoFiles();
    const spy = spyOn(component.viewTracesButtonClick, 'emit');
    await dom.findAndClick(viewTracesSelector);
    expect(spy).toHaveBeenCalledWith(false);
  });

  it('emits view traces event keeping legacy traces - without perfetto', async () => {
    await loadLegacySfFile();
    const spy = spyOn(component.viewTracesButtonClick, 'emit');
    await dom.findAndClick(viewTracesSelector);
    expect(spy).toHaveBeenCalledWith(true);
  });

  it('disables checkbox to keep legacy traces', async () => {
    await loadLegacySfFile();
    expect(component.shouldKeepLegacyFiles()).toBeTrue();
    const box = dom.get(keepLegacySelector);
    box.checkDisabled(true);
    box.checkInputChecked(true);

    await loadFiles([TraceType.SURFACE_FLINGER]);
    box.checkDisabled(true);
    box.checkInputChecked(false);

    await loadLegacyAndPerfettoFiles();
    box.checkDisabled(false);
    box.checkInputChecked(false);
  });

  it('updates keep legacy traces box from storage', async () => {
    await loadLegacyAndPerfettoFiles();
    await dom.findAndClick(keepLegacySelector);

    const newFixture = TestBed.createComponent(UploadTracesComponent);
    const newComponent = newFixture.componentInstance;
    const newDom = new DOMTestHelper(newFixture, newFixture.nativeElement);
    newDom.setComponentInput('storage', component.storage());
    newDom.setComponentInput('loadedFileReaders', []);
    await newDom.whenStable();

    await loadLegacyAndPerfettoFiles(newDom);

    newDom.get(keepLegacySelector).checkInputChecked(true);
    const spy = spyOn(newComponent.viewTracesButtonClick, 'emit');
    await newDom.findAndClick(viewTracesSelector);
    expect(spy).toHaveBeenCalledWith(true);
  });

  it('shows warning elements for traces without visualization', async () => {
    await loadFiles([TraceType.SHELL_TRANSITION]);
    await dom
      .get('.warning-icon')
      .checkTooltip(
        getReasonForNoTraceVisualization(TraceType.SHELL_TRANSITION),
      );
    dom.get(viewTracesSelector).checkDisabled(true);
    dom.get(keepLegacySelector).checkDisabled(true);
  });

  it('shows warning elements for legacy traces', async () => {
    await loadLegacySfFile();
    await dom
      .get('.warning-icon')
      .checkTooltip(component.legacyTraceWarningTooltip);
    dom.get(viewTracesSelector).checkDisabled(false);
    dom.get(keepLegacySelector).checkDisabled(true);
  });

  it('emits download traces event', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const spy = spyOn(component.downloadTracesClick, 'emit');
    await dom.findAndClick('.download-btn');
    expect(spy).toHaveBeenCalled();
  });

  it('disables edit/view traces functionality on trace view request events', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const buttons = [
      dom.get(viewTracesSelector),
      dom.get(removeTraceSelector),
      dom.get(clearAllSelector),
      dom.get(uploadSelector),
    ];
    const dropBox = dom.get('.drop-box');
    const spy = spyOn(component.filesUploaded, 'emit');

    await component.onWinscopeEvent(new AppTraceViewRequest());
    await dom.whenStable();
    buttons.forEach((button) => {
      button.checkDisabled(true);
    });
    await dropFileAndGetTransferredFiles();
    await addFileByClickAndGetTransferredFiles(true, dropBox);
    expect(spy).not.toHaveBeenCalled();

    await component.onWinscopeEvent(new AppTraceViewRequestHandled());
    await dom.whenStable();
    buttons.forEach((button) => {
      button.checkDisabled(false);
    });
    const files = await dropFileAndGetTransferredFiles();
    expect(spy).toHaveBeenCalledOnceWith(files);
    spy.calls.reset();
    await addFileByClickAndGetTransferredFiles(true, dropBox);
    expect(spy).toHaveBeenCalledOnceWith(files);
  });

  it('disables drop box and upload button when disabled input is true', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const dropBox = dom.get('.drop-box');
    const uploadBtn = dom.get(uploadSelector);
    const spy = spyOn(component.filesUploaded, 'emit');

    dom.setComponentInput('disabled', true);
    dom.setComponentInput('disabledTooltip', 'Disabled!');
    await dom.whenStable();

    uploadBtn.checkDisabled(true);
    dom.get('.download-btn').checkDisabled(true);
    expect(dropBox.getHTMLElement().classList.contains('disabled')).toBeTrue();

    await dropFileAndGetTransferredFiles();
    await addFileByClickAndGetTransferredFiles(true, dropBox);
    expect(spy).not.toHaveBeenCalled();
  });

  it('disables view traces, clear all, and remove trace buttons when isRemovingTracesDisabled is true', async () => {
    await loadFiles([TraceType.SURFACE_FLINGER]);
    const viewTracesBtn = dom.get(viewTracesSelector);
    const removeTraceBtn = dom.get(removeTraceSelector);
    const clearAllBtn = dom.get(clearAllSelector);
    const traceListItem = dom.get('.uploaded-files mat-list-item');

    const removeTraceSpy = spyOn(component.removeTrace, 'emit');
    const removeAllTracesSpy = spyOn(component.removeAllTraces, 'emit');
    const viewTracesSpy = spyOn(component.viewTracesButtonClick, 'emit');

    dom.setComponentInput('isRemovingTracesDisabled', true);
    await dom.whenStable();

    viewTracesBtn.checkDisabled(true);
    removeTraceBtn.checkDisabled(true);
    clearAllBtn.checkDisabled(true);
    expect(
      traceListItem.getHTMLElement().classList.contains('disabled-trace'),
    ).toBeTrue();

    await viewTracesBtn.click();
    expect(viewTracesSpy).not.toHaveBeenCalled();

    component.onClearButtonClick();
    expect(removeAllTracesSpy).not.toHaveBeenCalled();

    component.onRemoveTrace(
      new MouseEvent('click'),
      component.loadedFileReaders()[0],
    );
    expect(removeTraceSpy).not.toHaveBeenCalled();
  });

  it('displays warning banners when ShowTraceUploadWarning events received', async () => {
    const warningMessage1 = 'This is the first warning!';
    const warningMessage2 = 'This is the second warning!';
    const warningEvent1 = new ShowTraceUploadWarning(warningMessage1);
    const warningEvent2 = new ShowTraceUploadWarning(warningMessage2);

    // Initially, no banners should be visible
    expect(component.warningMessages().length).toBe(0);
    expect(dom.findAll(warningBannerSelector).length).toBe(0);

    // Simulate receiving the first event
    await component.onWinscopeEvent(warningEvent1);
    await dom.whenStable();

    // Assert first banner visibility and message content
    expect(component.warningMessages()).toEqual([warningMessage1]);
    let bannerElements = dom.findAll(warningBannerSelector);
    expect(bannerElements.length).toBe(1);
    bannerElements[0]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage1);

    // Simulate receiving the second event
    await component.onWinscopeEvent(warningEvent2);
    await dom.whenStable();

    // Assert both banners are visible with correct messages
    expect(component.warningMessages()).toEqual([
      warningMessage1,
      warningMessage2,
    ]);
    bannerElements = dom.findAll(warningBannerSelector);
    expect(bannerElements.length).toBe(2);
    bannerElements[0]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage1);
    bannerElements[1]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage2);

    // Simulate receiving the first event again (should not add duplicate)
    await component.onWinscopeEvent(warningEvent1);
    await dom.whenStable();
    expect(component.warningMessages()).toEqual([
      warningMessage1,
      warningMessage2,
    ]);
    expect(dom.findAll(warningBannerSelector).length).toBe(2);
  });

  it('clears specific warning banner when its close button is clicked', async () => {
    const warningMessage1 = 'Warning 1 to dismiss';
    const warningMessage2 = 'Warning 2 to keep';
    const warningEvent1 = new ShowTraceUploadWarning(warningMessage1);
    const warningEvent2 = new ShowTraceUploadWarning(warningMessage2);

    // Show the banners first
    await component.onWinscopeEvent(warningEvent1);
    await component.onWinscopeEvent(warningEvent2);
    await dom.whenStable();
    let warningBanners = dom.findAll(warningBannerSelector);
    expect(warningBanners.length).toBe(2);
    warningBanners[0]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage1);
    warningBanners[1]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage2);

    const firstBannerCloseButton = warningBanners[0].get(
      warningCloseButtonSelector,
    );
    await firstBannerCloseButton.click();

    // Assert only the first banner is removed
    warningBanners = dom.findAll(warningBannerSelector);
    expect(warningBanners.length).toBe(1);
    warningBanners[0]
      .get(warningMessageSelector)
      .checkTextExact(warningMessage2);
  });

  it('clears all warning banners when clear all button is clicked', async () => {
    const warningMessage1 = 'Warning before clear all 1!';
    const warningMessage2 = 'Warning before clear all 2!';
    const warningEvent1 = new ShowTraceUploadWarning(warningMessage1);
    const warningEvent2 = new ShowTraceUploadWarning(warningMessage2);
    await loadFiles([TraceType.SURFACE_FLINGER]); // Need a file to enable clear all

    // Show the banners first
    await component.onWinscopeEvent(warningEvent1);
    await component.onWinscopeEvent(warningEvent2);
    await dom.whenStable();
    expect(component.warningMessages().length).toBe(2);
    expect(dom.findAll(warningBannerSelector).length).toBe(2);

    // Click clear all
    await dom.findAndClick(clearAllSelector);

    // Assert banners are hidden
    expect(component.warningMessages().length).toBe(0);
    expect(dom.findAll(warningBannerSelector).length).toBe(0);
  });

  it('warning banners are not cleared when new files are uploaded', async () => {
    const warningMessage1 = 'Warning before new load 1!';
    const warningMessage2 = 'Warning before new load 2!';
    const warningEvent1 = new ShowTraceUploadWarning(warningMessage1);
    const warningEvent2 = new ShowTraceUploadWarning(warningMessage2);

    // Show the banners first
    await component.onWinscopeEvent(warningEvent1);
    await component.onWinscopeEvent(warningEvent2);
    await dom.whenStable();
    expect(component.warningMessages().length).toBe(2);
    expect(dom.findAll(warningBannerSelector).length).toBe(2);

    // Start a new external progress update
    const progressSubject = new Subject<ProgressUpdate>();
    component.setProgressObservable(progressSubject);
    await dom.whenStable();
    progressSubject.next({message: 'Loading new files...', percentage: 0});
    await dom.whenStable();

    // Assert banners are hidden
    expect(component.warningMessages().length).toBe(2);
    expect(dom.findAll(warningBannerSelector).length).toBe(2);
  });

  it('responds to external progress updates', async () => {
    const progressSubject = new Subject<ProgressUpdate>();
    component.setProgressObservable(progressSubject);
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();

    progressSubject.next({message: 'Test update', percentage: 50});
    await dom.whenStable();
    dom.get('load-progress').checkTextExact('Test update');
    progressSubject.next({message: '', percentage: 100, success: true});
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();

    component.setProgressObservable(undefined);
    await dom.whenStable();
    progressSubject.next({message: 'Test update', percentage: 50});
    await dom.whenStable();
    expect(dom.find('load-progress')).toBeUndefined();
  });

  describe('info banner UI', () => {
    it('displays generic info banner', async () => {
      expect(dom.find('.info-banner')).toBeUndefined();

      dom.setComponentInput('infoBanner', {
        text: 'Test Error Message',
        type: 'error',
        buttons: [
          {
            label: 'Retry',
            color: 'primary',
            id: InfoBannerAction.RETRY,
          },
          {
            label: 'Disconnect',
            color: 'warn',
            id: InfoBannerAction.DISCONNECT,
          },
        ],
      });
      await dom.whenStable();

      dom.get('.info-banner.error span').checkTextExact('Test Error Message');
      dom.get('.info-banner.error .retry-btn');
      dom.get('.info-banner.error .disconnect-btn');
    });

    it('displays warning info banner', async () => {
      expect(dom.find('.info-banner')).toBeUndefined();

      dom.setComponentInput('infoBanner', {
        text: 'Test Warning Message',
        type: 'warning',
        buttons: [
          {
            label: 'Disconnect',
            color: 'warn',
            id: InfoBannerAction.DISCONNECT,
          },
        ],
      });
      await dom.whenStable();

      dom
        .get('.info-banner.warning span')
        .checkTextExact('Test Warning Message');
      dom.get('.info-banner.warning .disconnect-btn');
    });

    it('emits action ID on banner button click', async () => {
      dom.setComponentInput('infoBanner', {
        text: 'Test Message',
        type: 'success',
        buttons: [
          {
            label: 'Action',
            color: 'primary',
            id: InfoBannerAction.RETRY,
          },
        ],
      });
      await dom.whenStable();

      let clickedActionId: InfoBannerAction | undefined;
      component.infoBannerButtonClick.subscribe((id: InfoBannerAction) => {
        clickedActionId = id;
      });

      const actionBtn = dom.get('.info-banner.success .retry-btn');
      await actionBtn.click();

      expect(clickedActionId).toBe(InfoBannerAction.RETRY);
    });
  });

  async function loadLegacySfFile(testDom = dom) {
    testDom.setComponentInput('loadedFileReaders', [
      new TestLegacyFileReaderBuilder()
        .setTraceFile(traceFile)
        .setType(TraceType.SURFACE_FLINGER)
        .setTimestamps([])
        .build(),
    ]);
    await testDom.whenStable();
  }

  async function loadFiles(traceTypes: TraceType[], testDom = dom) {
    const fileReaders = traceTypes.map((traceType) => {
      return new TestFileReaderBuilder()
        .setTraceFile(traceFile)
        .setType(traceType)
        .setTimestamps([])
        .build();
    });
    testDom.setComponentInput('loadedFileReaders', fileReaders);
    await testDom.whenStable();
  }

  async function loadLegacyAndPerfettoFiles(testDom = dom) {
    const legacyReader = new TestLegacyFileReaderBuilder()
      .setTraceFile(traceFile)
      .setType(TraceType.SURFACE_FLINGER)
      .setTimestamps([])
      .build();
    const perfettoReader = new TestFileReaderBuilder()
      .setTraceFile(traceFile)
      .setType(TraceType.WINDOW_MANAGER)
      .setTimestamps([])
      .build();
    testDom.setComponentInput('loadedFileReaders', [
      legacyReader,
      perfettoReader,
    ]);
    await testDom.whenStable();
  }

  async function dropFileAndGetTransferredFiles(
    withFile = true,
  ): Promise<File[]> {
    let dataTransfer: DataTransfer | undefined;
    if (withFile) {
      dataTransfer = new DataTransfer();
      dataTransfer.items.add(validSfFile);
    }
    const dropBox = dom.get('.drop-box');
    const event = new DragEvent('drop', {dataTransfer});
    await dropBox.dispatchEvent(event);
    return Array.from(dataTransfer?.files ?? []);
  }

  async function addFileByClickAndGetTransferredFiles(
    withFile = true,
    clickEl = dom.get(uploadSelector),
  ): Promise<File[]> {
    const dataTransfer = new DataTransfer();
    if (withFile) dataTransfer.items.add(validSfFile);
    const fileList = dataTransfer.files;

    const fileInput = dom.get('.drop-box input');
    const fileInputEl = fileInput.getHTMLElement<HTMLInputElement>();
    clickEl.addEventListener('click', () => {
      fileInputEl.files = fileList;
    });
    await clickEl.click();
    await fileInput.dispatchEvent(new Event('change'));
    return Array.from(fileList);
  }

  function checkOnlyProgressBarShowing(expectedMessage = 'Loading...') {
    dom.get('load-progress').checkTextExact(expectedMessage);
    expect(dom.find('.trace-actions-container')).toBeUndefined();
    expect(dom.find('.uploaded-files')).toBeUndefined();
    expect(dom.find('.drop-info')).toBeUndefined();
  }
});

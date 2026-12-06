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

import {TestBed} from '@angular/core/testing';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatIconModule} from '@angular/material/icon';
import {MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {setupTestEnvironment} from '@app/shared/testing/test_environment';
import {assertDefined} from '@common/assert';
import {DOMTestHelper} from '@common/testing/dom_test_helpers';
import {getFixtureFile} from '@common/testing/io_helpers';
import {waitToBeCalled} from '@common/testing/spy_utils';
import {Timer} from '@common/time/timer';
import {NonPerfettoParserProvider} from '@parsers/testing/fixture_utils';
import {
  CanvasEntry,
  MediaBasedTraceEntry,
  VideoEntry,
} from '@trace/media_based/media_based_trace_entry';
import {VideoFrameCache} from '@trace/media_based/video_frame_cache';
import {Parser} from '@trace_api/parser';

import {ViewerMediaBasedComponent} from './viewer_media_based_component';

describe('ViewerMediaBasedComponent', () => {
  beforeAll(() => {
    setupTestEnvironment();
  });

  let component: ViewerMediaBasedComponent;
  let dom: DOMTestHelper<ViewerMediaBasedComponent>;
  let screenshotImage: ImageBitmap;
  let screenRecordingParser: Parser<MediaBasedTraceEntry>;
  let srFrame: MediaBasedTraceEntry;

  beforeAll(async () => {
    screenRecordingParser = (await new NonPerfettoParserProvider()
      .addFile(
        'traces/elapsed_and_real_timestamp/screen_recording_metadata_v2.mp4',
      )
      .get()) as Parser<MediaBasedTraceEntry>;
    const screenshotFile = await getFixtureFile(
      'traces/screenshot/screenshot_2.png',
    );
    screenshotImage = await createImageBitmap(screenshotFile);
    srFrame = await screenRecordingParser.getEntry(1);
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        MatCardModule,
        MatTooltipModule,
        MatButtonModule,
        MatIconModule,
        MatSelectModule,
        NoopAnimationsModule,
        ViewerMediaBasedComponent,
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ViewerMediaBasedComponent);
    component = fixture.componentInstance;
    dom = new DOMTestHelper(fixture, fixture.nativeElement);
    dom.setComponentInput('titles', ['Screen recording']);
    await dom.whenStable();
  });

  it('can be created', () => {
    expect(component).toBeTruthy();
  });

  it('renders title correctly', async () => {
    const title = dom.get('.overlay-title');
    title.checkText('Screen');

    dom.setComponentInput('titles', ['Screenshot']);
    await dom.whenStable();
    title.checkTextExact('Screenshot');

    dom.setComponentInput('titles', ['Screenshot.png']);
    await dom.whenStable();
    title.checkTextExact('Screenshot');

    dom.setComponentInput('titles', ['Screenshot.png (parent.zip)']);
    await dom.whenStable();
    title.checkTextExact('Screenshot');

    dom.setComponentInput('titles', ['Screenshot (parent.zip)']);
    await dom.whenStable();
    title.checkTextExact('Screenshot');
  });

  it('can be minimized and maximized', async () => {
    const container = dom.get('.container');
    const buttonMinimize = dom.get('.button-minimize');
    const videoContainer = dom.get('.video-container').getHTMLElement();
    expect(videoContainer.style.height).toBe('');
    container.checkClassName('minimized', false);

    await buttonMinimize.click();
    expect(videoContainer.style.height).toBe('0px');
    container.checkClassName('minimized', true);

    await buttonMinimize.click();
    expect(videoContainer.style.height).toBe('');
    container.checkClassName('minimized', false);
  });

  it('forces minimized state', async () => {
    const container = dom.get('.container');
    dom.setComponentInput('forceMinimize', true);
    await dom.whenStable();

    const buttonMinimize = dom.get('.button-minimize');
    const videoContainer = dom.get('.video-container').getHTMLElement();
    expect(videoContainer.style.height).toBe('0px');
    buttonMinimize.checkDisabled(true);
    container.checkClassName('minimized', true);

    dom.setComponentInput('forceMinimize', false);
    await dom.whenStable();
    expect(videoContainer.style.height).toBe('');
    buttonMinimize.checkDisabled(false);
    container.checkClassName('minimized', false);
  });

  it('can toggle maximize overlay size', async () => {
    const container = dom.get('.container');
    const containerEl = container.getHTMLElement();
    container.checkClassName('maximized', false);
    expect(containerEl.style.width).toEqual('');

    const buttonMaximize = await dom.findAndClick('.button-maximize');
    container.checkClassName('maximized', true);
    expect(containerEl.style.width).toEqual(containerEl.style.maxWidth);

    await buttonMaximize.click();
    expect(component.isMaximized()).toBeFalse();
    container.checkClassName('maximized', false);
    expect(containerEl.style.width).toEqual('');
  });

  it('resets drag position when maximizing and restores it when un-maximizing', async () => {
    const cdkDrag = assertDefined(component.cdkDrag());
    const fakePosition = {x: 10, y: 20};
    spyOn(cdkDrag, 'getFreeDragPosition').and.returnValue(fakePosition);
    const positionSpy = spyOn(cdkDrag, 'setFreeDragPosition').and.callThrough();

    const buttonMaximize = await dom.findAndClick('.button-maximize');
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;
    const maxWidth = getContainerMaxWidth();
    const L0 = windowWidth * 0.8;
    const T0 = windowHeight * 0.2;
    const expectedX = (windowWidth - maxWidth) / 2 - L0;
    const expectedY = 0 - T0;
    expect(positionSpy).toHaveBeenCalledOnceWith({x: expectedX, y: expectedY});

    positionSpy.calls.reset();
    await buttonMaximize.click();
    expect(positionSpy).toHaveBeenCalledOnceWith(fakePosition);
  });

  it('un-maximizes when container is resized smaller than max width', async () => {
    const container = dom.get('.container');
    const containerEl = container.getHTMLElement();

    const buttonMaximize = await dom.findAndClick('.button-maximize');
    container.checkClassName('maximized', true);
    const maxWidth = getContainerMaxWidth();
    expect(maxWidth).toBeGreaterThan(0);

    containerEl.style.width = `${maxWidth - 10}px`;
    await new Timer(500, 50).wait(() => {
      return !component.isMaximized();
    });
    await dom.whenStable();
    container.checkClassName('maximized', false);
  });

  it('disables maximize button when forceMinimize is true', async () => {
    dom.setComponentInput('forceMinimize', true);
    await dom.whenStable();

    const buttonMaximize = dom.get('.button-maximize');
    buttonMaximize.checkDisabled(true);

    dom.setComponentInput('forceMinimize', false);
    await dom.whenStable();
    buttonMaximize.checkDisabled(false);
  });

  it('un-minimizes when maximize button is clicked', async () => {
    const container = dom.get('.container');
    const buttonMaximize = dom.get('.button-maximize');

    const buttonMinimize = await dom.findAndClick('.button-minimize');
    buttonMinimize.checkTextExact('maximize');
    buttonMaximize.checkTextExact('fullscreen');
    container.checkClassName('maximized', false);
    container.checkClassName('minimized', true);

    await buttonMaximize.click();
    buttonMinimize.checkTextExact('minimize');
    buttonMaximize.checkTextExact('fullscreen_exit');
    container.checkClassName('maximized', true);
    container.checkClassName('minimized', false);
  });

  it('un-maximizes when minimize button is clicked and restores maximized state when un-minimized', async () => {
    const minimize = async () => {
      await dom.get('.button-minimize').click();
    };
    const unminimize = minimize;
    await checkHowMinimizeAffectsMaximize(minimize, unminimize);
  });

  it('un-maximizes when forceMinimize is true and restores maximized state when forceMinimize is false', async () => {
    const minimize = async () => {
      dom.setComponentInput('forceMinimize', true);
      await dom.whenStable();
    };
    const unminimize = async () => {
      dom.setComponentInput('forceMinimize', false);
      await dom.whenStable();
    };
    await checkHowMinimizeAffectsMaximize(minimize, unminimize);
  });

  it('preserves pre-maximized dimensions', async () => {
    const container = dom.get('.container');
    const containerEl = container.getHTMLElement();
    const buttonMaximize = dom.get('.button-maximize');
    const buttonMinimize = dom.get('.button-minimize');
    const originalWidth = containerEl.style.width;

    // For maximize -> minimize -> maximize -> un-maximize, original dimensions
    // should be preserved.
    await buttonMaximize.click();
    await buttonMinimize.click();
    await buttonMaximize.click();
    await buttonMaximize.click();
    container.checkClassName('maximized', false);
    container.checkClassName('minimized', false);
    expect(containerEl.style.width).toEqual(originalWidth);
  });

  it('updates width on window resize when minimized in maximized state', async () => {
    const container = dom.get('.container');
    const containerEl = container.getHTMLElement();
    const buttonMaximize = dom.get('.button-maximize');
    const buttonMinimize = dom.get('.button-minimize');

    await buttonMaximize.click();
    const initialMaxWidth = getContainerMaxWidth();
    expect(containerEl.style.width).toEqual(`${initialMaxWidth}px`);

    await buttonMinimize.click();

    const newWindowWidth = Math.floor(initialMaxWidth / 2);
    spyOnProperty(window, 'innerWidth').and.returnValue(newWindowWidth);
    await resizeWindow();

    const newMaxWidth = getContainerMaxWidth();
    expect(newMaxWidth).toBeLessThan(initialMaxWidth);
    expect(containerEl.style.width).toEqual(`${newMaxWidth}px`);
  });

  it('shows video', async () => {
    const initialMaxWidth = getContainerMaxWidth();
    dom.setComponentInput('currentTraceEntries', [srFrame]);
    await dom.whenStable();

    await new Timer(5000, 50).wait(() => {
      return getContainerMaxWidth() !== initialMaxWidth;
    });

    const videoContainer = dom.get('.video-container');
    expect(videoContainer.find('video')).toBeDefined();
    expect(getContainerMaxWidth()).not.toEqual(initialMaxWidth);
  });

  it('shows no frame message', () => {
    dom.get('.video-container').checkTextExact('No frame to show.');
  });

  it('image updated on selector entry change', async () => {
    const entry0 = new CanvasEntry(makeSpyImage());
    const spy0 = spyOn(assertDefined(await entry0.getFrame()), 'tryDrawOnCanvas');
    const entry1 = new CanvasEntry(makeSpyImage());
    const spy1 = spyOn(assertDefined(await entry1.getFrame()), 'tryDrawOnCanvas');
    dom.setComponentInput('currentTraceEntries', [entry0, entry1]);
    dom.setComponentInput('titles', ['Screenshot 1', 'Screenshot 2']);
    await dom.whenStable();
    expect(spy0).toHaveBeenCalledTimes(1);
    expect(spy1).not.toHaveBeenCalled();

    await dom.openMatSelect();
    const options = dom.getMatSelectPanel().findAll('mat-option');

    await options[1].click();
    expect(spy0).toHaveBeenCalledTimes(1);
    expect(spy1).toHaveBeenCalledTimes(1);

    await options[1].click();
    expect(spy0).toHaveBeenCalledTimes(1);
    expect(spy1).toHaveBeenCalledTimes(1);

    await options[0].click();
    expect(spy0).toHaveBeenCalledTimes(2);
    expect(spy1).toHaveBeenCalledTimes(1);

    await options[0].click();
    expect(spy0).toHaveBeenCalledTimes(2);
    expect(spy1).toHaveBeenCalledTimes(1);
  });

  it('emits event on overlay trace change', async () => {
    const emitSpy = spyOn(component.onOverlayMediaBasedTraceChange, 'emit');
    const entry0 = new CanvasEntry(makeSpyImage());
    const spy0 = spyOn(assertDefined(await entry0.getFrame()), 'tryDrawOnCanvas');
    const entry1 = new CanvasEntry(makeSpyImage());
    const spy1 = spyOn(assertDefined(await entry1.getFrame()), 'tryDrawOnCanvas');
    dom.setComponentInput('currentTraceEntries', [entry0, entry1]);
    dom.setComponentInput('titles', ['Screenshot 1', 'Screenshot 2']);
    await dom.whenStable();
    expect(spy0).toHaveBeenCalledTimes(1);
    expect(spy1).not.toHaveBeenCalled();

    await dom.openMatSelect();
    const options = dom.getMatSelectPanel().findAll('mat-option');

    await options[1].click();
    expect(emitSpy).toHaveBeenCalledOnceWith(1);
    expect(spy0).toHaveBeenCalledTimes(1);
    expect(spy1).toHaveBeenCalledTimes(1);
  });

  it('video frame updated on selector entry change', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new VideoEntry(makeVideoBlob(), 0),
      new VideoEntry(makeVideoBlob(), 0),
    ]);
    dom.setComponentInput('titles', ['Screenshot 1', 'Screenshot 2']);
    await dom.whenStable();

    let url = component.safeUrl;

    await dom.openMatSelect();
    const options = dom.getMatSelectPanel().findAll('mat-option');

    await options[1].click();
    expect(component.safeUrl).not.toEqual(url);
    url = component.safeUrl;

    await options[1].click();
    expect(component.safeUrl).toEqual(url);

    await options[0].click();
    expect(component.safeUrl).not.toEqual(url);
    url = component.safeUrl;

    await options[0].click();
    expect(component.safeUrl).toEqual(url);
  });

  it('does not update frame if trace entries do not change', async () => {
    const entry = new CanvasEntry(screenshotImage);
    const spy = spyOn(
      assertDefined(await entry.getFrame()),
      'tryDrawOnCanvas',
    );
    dom.setComponentInput('currentTraceEntries', [entry]);
    dom.setComponentInput('titles', ['Screenshot 1']);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);

    dom.setComponentInput('titles', ['Screenshot 1', 'Screenshot 2']);
    await dom.whenStable();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('updates max container size on window resize', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new CanvasEntry(screenshotImage),
    ]);
    await dom.whenStable();

    const initialMaxWidth = getContainerMaxWidth();
    const newWindowHeight = window.innerHeight / 2;
    spyOnProperty(window, 'innerHeight').and.returnValue(newWindowHeight);
    await resizeWindow();
    const maxWidthAfterNewWindowHeight = getContainerMaxWidth();
    expect(maxWidthAfterNewWindowHeight < initialMaxWidth).toBeTrue();

    const newWindowWidth = maxWidthAfterNewWindowHeight / 2;
    spyOnProperty(window, 'innerWidth').and.returnValue(newWindowWidth);
    await resizeWindow();
    expect(getContainerMaxWidth() < maxWidthAfterNewWindowHeight).toBeTrue();
  });

  it('updates max container size when video dimensions are loaded', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new VideoEntry(makeVideoBlob(), 0),
    ]);
    await dom.whenStable();
    const initialMaxWidth = getContainerMaxWidth();

    const canvas = dom.get('canvas').getHTMLElement<HTMLCanvasElement>();
    canvas.width = 100;
    canvas.height = 500;

    const video = dom.get('video').getHTMLElement<HTMLVideoElement>();
    Object.defineProperty(video, 'readyState', {value: 0, configurable: true});
    Object.defineProperty(video, 'videoWidth', {
      value: 400,
      configurable: true,
    });
    Object.defineProperty(video, 'videoHeight', {
      value: 500,
      configurable: true,
    });

    await new Timer(100).sleepMs();
    await dom.whenStable();
    expect(getContainerMaxWidth()).toBe(initialMaxWidth);

    Object.defineProperty(video, 'readyState', {value: 4, configurable: true});
    await new Timer(100).sleepMs();
    await dom.whenStable();

    const headerHeight = dom.get('.header').getHTMLElement().clientHeight ?? 0;
    const maxHeight = window.innerHeight - 140;
    const expectedMaxWidthForVideoRatio = Math.min(
      ((maxHeight - headerHeight) * 400) / 500,
      window.innerWidth,
    );
    expect(getContainerMaxWidth()).toBe(expectedMaxWidthForVideoRatio);
  });

  it('emits event on double click', async () => {
    const emitSpy = spyOn(component.onSetActiveTrace, 'emit');
    expect(dom.find('.info-icon')).toBeUndefined();
    const container = dom.get('.container');
    await container.doubleClick();
    expect(emitSpy).not.toHaveBeenCalled();

    dom.setComponentInput('enableDoubleClick', true);
    await dom.whenStable();
    expect(dom.find('.info-icon')).toBeDefined();
    await container.doubleClick();
    expect(emitSpy).toHaveBeenCalledOnceWith(0);
  });

  it('does not emit event on double click if in playback mode', async () => {
    const emitSpy = spyOn(component.onSetActiveTrace, 'emit');
    dom.setComponentInput('enableDoubleClick', true);
    dom.setComponentInput('isInPlaybackMode', true);
    await dom.whenStable();
    const container = dom.get('.container');
    await container.doubleClick();
    expect(emitSpy).not.toHaveBeenCalled();
  });

  it('emits event on context menu click', async () => {
    const emitSpy = spyOn(component.onSetActiveTrace, 'emit');
    await dom.get('.container').openContextMenu();
    await dom.findAndClickInDocument('.context-menu-item');
    expect(emitSpy).toHaveBeenCalledOnceWith(0);
  });

  it('does not open context menu if in playback mode', async () => {
    dom.setComponentInput('isInPlaybackMode', true);
    await dom.whenStable();
    await dom.get('.container').openContextMenu();
    expect(dom.findInDocument('.context-menu')).toBeUndefined();
  });

  it('shows loading message', async () => {
    await checkFetchingEntriesMessage();
  });

  it('shows loading message when video entry is seeking', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new VideoEntry(makeVideoBlob(), 10),
    ]);
    await checkFetchingEntriesMessage();
  });

  it('does not show loading message if update is too fast', async () => {
    dom.setComponentInput('fetchingGroupId', 1);
    await dom.whenStable();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
    dom.setComponentInput('fetchingGroupId', undefined);
    await dom.whenStable();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
    await new Timer(500).sleepMs();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
  });

  it('does not show loading message if update is not sequential', async () => {
    dom.setComponentInput('fetchingGroupId', 1);
    await dom.whenStable();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
    dom.setComponentInput('fetchingGroupId', undefined);
    await dom.whenStable();
    dom.setComponentInput('fetchingGroupId', 2);
    await dom.whenStable();
    dom.setComponentInput('fetchingGroupId', undefined);
    await dom.whenStable();
    await new Timer(1500).sleepMs();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
  });

  it('disables select if in playback mode', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new VideoEntry(makeVideoBlob(), 0),
      new VideoEntry(makeVideoBlob(), 0),
    ]);
    dom.setComponentInput('titles', ['Screenshot 1', 'Screenshot 2']);
    dom.setComponentInput('isInPlaybackMode', true);
    await dom.whenStable();
    await dom.openMatSelect();
    expect(dom.isMatSelectOpen()).toBeFalse();
  });

  it('keeps canvas alive when switching to video until video seek time reached', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new CanvasEntry(screenshotImage),
    ]);
    await dom.whenStable();
    expect(dom.find('canvas')).toBeDefined();

    const seekSpy = spyOn(component, 'onVideoSeeked');
    dom.setComponentInput('currentTraceEntries', [srFrame]);
    dom.detectChanges();
    await dom.whenStable();
    expect(dom.find('canvas')).toBeDefined();
    expect(dom.find('video')).toBeDefined();

    await waitToBeCalled(seekSpy, 1);
    seekSpy.and.callThrough();
    component.onVideoSeeked();
    const canvas = dom.find('canvas')?.getHTMLElement();
    expect(canvas?.style.display).toBe('none');
  });

  it('does not keep canvas alive if no entries with frames alive', async () => {
    dom.setComponentInput('currentTraceEntries', [
      new CanvasEntry(screenshotImage),
    ]);
    await dom.whenStable();
    expect(dom.find('canvas')).toBeDefined();

    dom.setComponentInput('currentTraceEntries', []);
    await dom.whenStable();
    expect(dom.find('canvas')).toBeUndefined();
  });

  function getContainerMaxWidth(): number {
    const container = dom.get('.container').getHTMLElement();
    return Number(container.style.maxWidth.slice(0, -2));
  }

  async function resizeWindow() {
    window.dispatchEvent(new Event('resize'));
    await dom.whenStable();
  }

  function makeSpyImage(): jasmine.SpyObj<ImageBitmap> {
    return jasmine.createSpyObj<ImageBitmap>('image', ['close']);
  }

  function makeVideoBlob(): Blob {
    return new Blob([], {type: 'video/mp4'});
  }

  async function checkHowMinimizeAffectsMaximize(
    minimize: () => Promise<void>,
    unminimize: () => Promise<void>,
  ) {
    const container = dom.get('.container');
    const buttonMaximize = dom.get('.button-maximize');
    const buttonMinimize = dom.get('.button-minimize');

    await buttonMaximize.click();
    container.checkClassName('maximized', true);
    container.checkClassName('minimized', false);
    buttonMinimize.checkTextExact('minimize');
    buttonMaximize.checkTextExact('fullscreen_exit');

    await minimize();
    container.checkClassName('maximized', false);
    container.checkClassName('minimized', true);
    buttonMinimize.checkTextExact('maximize');
    buttonMaximize.checkTextExact('fullscreen');

    await unminimize();
    container.checkClassName('maximized', true);
    container.checkClassName('minimized', false);
    buttonMinimize.checkTextExact('minimize');
    buttonMaximize.checkTextExact('fullscreen_exit');
  }

  async function checkFetchingEntriesMessage() {
    dom.setComponentInput('fetchingGroupId', 1);
    await dom.whenStable();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
    await new Timer(1500).sleepMs();
    expect(dom.find('.fetching-entries-message')).toBeDefined();
    dom.setComponentInput('fetchingGroupId', undefined);
    await dom.whenStable();
    expect(dom.find('.fetching-entries-message')).toBeUndefined();
  }
});

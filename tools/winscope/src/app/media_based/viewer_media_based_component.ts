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
import {CdkDrag, DragDropModule} from '@angular/cdk/drag-drop';
import {CdkMenuModule} from '@angular/cdk/menu';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  output,
  Signal,
  signal,
  viewChild,
} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatIconModule} from '@angular/material/icon';
import {MatSelectChange, MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {DomSanitizer, SafeUrl} from '@angular/platform-browser';
import {assertDefined} from '@common/assert';
import {Point} from '@common/geometry/point';
import {Size} from '@common/geometry/size';
import {Timer} from '@common/time/timer';
import {globalConfig} from '@compat/global_config';
import {DeploymentLocation, getDeploymentLocation} from '@compat/location';

import {MediaBasedFrame} from '@trace/media_based/media_based_frame';
import {MediaBasedTraceEntry} from '@trace/media_based/media_based_trace_entry';

const VIDEO_ELEMENT: string = 'videoElement';
const FRAME_CANVAS_ELEMENT_OVERLAY: string = 'frameCanvasElementOverlay';

/**
 * HTMLMediaElement readyState values.
 * https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/readyState
 */
enum MediaReadyState {
  HAVE_NOTHING = 0,
  HAVE_METADATA = 1,
  HAVE_CURRENT_DATA = 2,
  HAVE_FUTURE_DATA = 3,
  HAVE_ENOUGH_DATA = 4,
}

/**
 * Component for the Media Based viewer.
 */
@Component({
  selector: 'viewer-media-based',
  standalone: true,
  imports: [
    DragDropModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatTooltipModule,
    CdkMenuModule,
  ],
  templateUrl: './viewer_media_based_component.ng.html',
  styleUrls: ['viewer_media_based_component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  host: {
    '(window:resize)': 'onResize()',
  },
})
export class ViewerMediaBasedComponent {
  safeUrl: SafeUrl | undefined = undefined;
  showFetchingEntriesMessage = false;
  currentTraceEntriesIndex = 0;
  keepCanvasAlive = false;
  private isOverlayFrameActive = false;

  private readonly shouldMinimize = signal(false);
  private readonly shouldMaximize = signal(false);

  readonly isMinimized = computed(() => {
    return this.forceMinimize() || this.shouldMinimize();
  });
  readonly isMaximized = computed(() => {
    return this.shouldMaximize() && !this.isMinimized();
  });

  readonly onOverlayMediaBasedTraceChange = output<number>();
  readonly onSetActiveTrace = output<number>();

  readonly cdkDrag: Signal<CdkDrag | undefined> = viewChild(CdkDrag);
  readonly videoElement: Signal<ElementRef<HTMLVideoElement> | undefined> =
    viewChild<ElementRef<HTMLVideoElement>>(VIDEO_ELEMENT);
  private readonly canvasElement: Signal<
    ElementRef<HTMLCanvasElement> | undefined
  > = viewChild<ElementRef<HTMLCanvasElement>>(FRAME_CANVAS_ELEMENT_OVERLAY);

  readonly elementRef: ElementRef<HTMLElement> = inject(
    ElementRef<HTMLElement>,
  );
  private readonly sanitizer = inject(DomSanitizer);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);

  constructor() {
    effect(() => {
      const fetchingGroupId = this.fetchingGroupId();
      if (fetchingGroupId === undefined) {
        this.showFetchingEntriesMessage = false;
        this.changeDetectorRef.detectChanges();
        return;
      }
      void new Timer(1500).sleepMs().then(() => {
        if (this.fetchingGroupId() !== fetchingGroupId) {
          return;
        }
        const entry = this.currentTraceEntries().at(
          this.currentTraceEntriesIndex,
        );
        if (
          entry &&
          (this.hasImageToShow(entry) ||
            (this.hasVideoToShow(entry) &&
              this.isVideoSeeked(entry.videoTimeSeconds)))
        ) {
          return;
        }
        this.showFetchingEntriesMessage = true;
        this.changeDetectorRef.detectChanges();
      });
    });

    effect(() => {
      const currentTraceEntries = this.currentTraceEntries();
      if (currentTraceEntries.length === 0) {
        this.isOverlayFrameActive = false;
        this.keepCanvasAlive = false;
        return;
      }
      if (this.safeUrl === undefined) {
        this.tryUpdateSafeUrl();
      }
      this.tryUpdateRenderedFrame();
    });

    afterNextRender(() => {
      this.resetFrameSizeWorker();
      this.updateMaxContainerSize();
      this.setupContainerResizeObserver();
    });
  }

  readonly currentTraceEntries = input<readonly MediaBasedTraceEntry[]>([]);
  readonly titles = input<readonly string[]>([]);
  readonly forceMinimize = input<boolean>(false);
  readonly enableDoubleClick = input<boolean>(false);
  readonly fetchingGroupId = input<number | undefined>(undefined);
  readonly isInPlaybackMode = input<boolean>(false);

  readonly hasOneOrLessTitles = computed(() => {
    return this.titles().length <= 1;
  });

  private frameSize: Size = {width: 720, height: 1280}; // default for Flicker
  private frameSizeWorker: number | undefined;
  private preMaximizedWidth = '';
  private preMaximizedDragPosition: Point = {x: 0, y: 0};
  private containerResizeObserver: ResizeObserver | undefined;
  private currentMaxWidth = 0;

  ngOnDestroy() {
    this.clearFrameSizeWorker();
    this.containerResizeObserver?.disconnect();
  }

  onResize() {
    this.updateMaxContainerSize();
  }

  onMinimizeButtonClick() {
    this.shouldMinimize.update((prev) => !prev);
  }

  onMaximizeButtonClick() {
    const container = this.getContainer();
    if (!this.isMaximized()) {
      if (!this.shouldMaximize() && container) {
        this.preMaximizedWidth = container.style.width;
        this.preMaximizedDragPosition =
          this.cdkDrag()?.getFreeDragPosition() ?? {
            x: 0,
            y: 0,
          };
      }
      this.shouldMaximize.set(true);
      this.shouldMinimize.set(false);
    } else {
      this.shouldMaximize.set(false);
      if (container) {
        container.style.width = this.preMaximizedWidth;
      }
      this.cdkDrag()?.setFreeDragPosition(this.preMaximizedDragPosition);
    }
    this.updateMaxContainerSize();
  }

  hasImageToShow(
    curr = this.currentTraceEntries().at(this.currentTraceEntriesIndex),
  ): boolean {
    // When drawing a new overlay frame from video decoding, keepCanvasAlive is
    // set to true so the previous canvas frame can remain visible until the new
    // frame is ready, preventing flicker.
    if (this.keepCanvasAlive) {
      return true;
    }

    // keepCanvasAlive is set to false after video element seeking. We therefore
    // require curr.frameData === undefined so that video entries don't leave an
    // old canvas frame visible on top of the video element.
    return curr !== undefined && curr.frameData === undefined;
  }

  hasVideoToShow(
    curr = this.currentTraceEntries().at(this.currentTraceEntriesIndex),
  ): boolean {
    return (
      this.safeUrl !== undefined &&
      curr !== undefined &&
      curr.frameData !== undefined
    );
  }

  getCurrentTime(): number | undefined {
    return this.currentTraceEntries().at(this.currentTraceEntriesIndex)
      ?.videoTimeSeconds;
  }

  onSelectChange(event: MatSelectChange) {
    this.currentTraceEntriesIndex = event.value;
    this.isOverlayFrameActive = false;
    this.keepCanvasAlive = false;
    this.tryUpdateSafeUrl();
    this.tryUpdateRenderedFrame();
    this.updateFrameSize();
    event.source.close();
    this.onOverlayMediaBasedTraceChange.emit(this.currentTraceEntriesIndex);
  }

  onOverlayDoubleClicked() {
    if (this.enableDoubleClick()) {
      this.onSetAsActiveTimeline();
    }
  }

  onSetAsActiveTimeline() {
    if (!this.isInPlaybackMode()) {
      this.onSetActiveTrace.emit(this.currentTraceEntriesIndex);
    }
  }

  onVideoSeeked() {
    if (!this.isExperimental() || !this.isOverlayFrameActive) {
      this.keepCanvasAlive = false;
      this.changeDetectorRef.detectChanges();
    }
  }

  private async tryUpdateRenderedFrame() {
    const canvasElement = this.canvasElement();
    if (!canvasElement) {
      return;
    }
    const entry = this.currentTraceEntries().at(this.currentTraceEntriesIndex);
    if (!entry) {
      return;
    }

    // For video entries (where frameData !== undefined), we maintain
    // independent mechanisms to:
    // - draw canvas frames from video decoding
    // - render a video element updated through video seeking
    // If the video has already finished seeking, the video element is already
    // showing the correct frame so we skip drawing the canvas frame.
    if (
      entry.frameData !== undefined &&
      (!this.isExperimental() || this.isVideoSeeked(entry.videoTimeSeconds))
    ) {
      this.isOverlayFrameActive = false;
      return;
    }
    const frame = await entry.getFrame();
    if (frame) {
      if (entry.frameData !== undefined) {
        this.isOverlayFrameActive = true;
      } else {
        this.isOverlayFrameActive = false;
      }
      this.drawFrame(frame, canvasElement.nativeElement);
      return;
    }
    if (entry.frameData !== undefined) {
      this.isOverlayFrameActive = false;
    }
  }

  private isVideoSeeked(targetTimeSeconds: number): boolean {
    const video = this.videoElement()?.nativeElement;
    if (
      !video ||
      video.seeking ||
      video.readyState < MediaReadyState.HAVE_CURRENT_DATA
    ) {
      return false;
    }
    return Math.abs(video.currentTime - targetTimeSeconds) < 0.05;
  }

  private drawFrame(
    frame: MediaBasedFrame<ImageBitmap>,
    canvas: HTMLCanvasElement,
  ) {
    frame.tryDrawOnCanvas(canvas);
    this.keepCanvasAlive = true;
    this.changeDetectorRef.detectChanges();
  }

  private resetFrameSizeWorker() {
    if (this.frameSizeWorker === undefined) {
      this.frameSizeWorker = window.setInterval(
        () => this.updateFrameSize(),
        50,
      );
    }
  }

  private updateFrameSize() {
    const video = this.videoElement()?.nativeElement;
    // While switching to the video element, keepCanvasAlive remains true until
    // onVideoSeeked() fires so the previously drawn canvas frame remains
    // visible without flickering. Once seeked, keepCanvasAlive is set to false
    // and the video element takes over.
    const showVideo = this.hasVideoToShow() && !this.keepCanvasAlive;
    if (showVideo) {
      if (video && video.readyState > 0) {
        this.frameSize = {
          width: video.videoWidth,
          height: video.videoHeight,
        };
        this.clearFrameSizeWorker();
        this.updateMaxContainerSize();
      }
      return;
    }
    const canvas = this.canvasElement()?.nativeElement;
    if (canvas) {
      this.frameSize = {
        width: canvas.width,
        height: canvas.height,
      };
      this.clearFrameSizeWorker();
      this.updateMaxContainerSize();
      return;
    }
  }

  private updateMaxContainerSize() {
    this.ngZone.run(() => {
      const container = assertDefined(this.getContainer());
      const maxHeight = window.innerHeight - 140;
      const headerHeight =
        this.elementRef.nativeElement.querySelector('.header')?.clientHeight ??
        0;
      const maxWidth = Math.min(
        ((maxHeight - headerHeight) * this.frameSize.width) /
          this.frameSize.height,
        window.innerWidth,
      );
      this.currentMaxWidth = maxWidth;
      container.style.maxWidth = `${maxWidth}px`;
      if (this.shouldMaximize()) {
        container.style.width = `${maxWidth}px`;
        this.repositionContainer();
      }
      this.changeDetectorRef.detectChanges();
    });
  }

  private repositionContainer() {
    const maxWidth = this.currentMaxWidth;
    const windowWidth = window.innerWidth;
    const windowHeight = window.innerHeight;
    const targetX = (windowWidth - maxWidth) / 2;
    const targetY = 0;
    const L0 = windowWidth * 0.8;
    const T0 = windowHeight * 0.2;
    const offsetX = targetX - L0;
    const offsetY = targetY - T0;
    this.cdkDrag()?.setFreeDragPosition({x: offsetX, y: offsetY});
  }

  private setupContainerResizeObserver() {
    const container = this.getContainer();
    if (!container) {
      return;
    }
    this.containerResizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.contentRect.width;
        if (this.isMaximized() && this.currentMaxWidth - width > 5) {
          this.ngZone.run(() => {
            this.shouldMaximize.set(false);
          });
        }
      }
    });
    this.containerResizeObserver.observe(container);
  }

  private clearFrameSizeWorker() {
    window.clearInterval(this.frameSizeWorker);
    this.frameSizeWorker = undefined;
  }

  private tryUpdateSafeUrl() {
    const curr = this.currentTraceEntries().at(this.currentTraceEntriesIndex);
    if (curr !== undefined && curr.frameData !== undefined) {
      this.safeUrl = this.sanitizer.bypassSecurityTrustUrl(URL.createObjectURL(curr.frameData));
      this.changeDetectorRef.detectChanges();
      this.resetFrameSizeWorker();
    }
  }

  private getContainer(): HTMLElement | undefined {
    return (
      this.elementRef.nativeElement.querySelector<HTMLElement>('.container') ??
      undefined
    );
  }

  private isExperimental(): boolean {
    const hostname = location.hostname;
    return getDeploymentLocation(hostname) !== DeploymentLocation.PROD;
  }
}

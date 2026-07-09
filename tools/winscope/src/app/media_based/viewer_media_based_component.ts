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
import {DragDropModule} from '@angular/cdk/drag-drop';
import {CdkMenuModule} from '@angular/cdk/menu';
import {afterNextRender, ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, effect, ElementRef, inject, input, NgZone, output, viewChild, Signal} from '@angular/core';
import {MatButtonModule} from '@angular/material/button';
import {MatCardModule} from '@angular/material/card';
import {MatIconModule} from '@angular/material/icon';
import {MatSelectChange, MatSelectModule} from '@angular/material/select';
import {MatTooltipModule} from '@angular/material/tooltip';
import {DomSanitizer, SafeUrl} from '@angular/platform-browser';
import {assertDefined} from '@common/assert';
import {Size} from '@common/geometry/size';
import {Timer} from '@common/time/timer';

import {MediaBasedTraceEntry} from '@trace/media_based/media_based_trace_entry';

const VIDEO_ELEMENT: string = 'videoElement';
const FRAME_CANVAS_ELEMENT_OVERLAY: string = 'frameCanvasElementOverlay';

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
  safeUrl: SafeUrl|undefined = undefined;
  showFetchingEntriesMessage = false;
  shouldMinimize = false;
  index = 0;
  keepCanvasAlive = false;

  readonly onOverlayMediaBasedTraceChange = output<number>();
  readonly onSetActiveTrace = output<number>();

  readonly videoElement: Signal<ElementRef<HTMLVideoElement>|undefined> =
      viewChild<ElementRef<HTMLVideoElement>>(VIDEO_ELEMENT);
  private readonly canvasElement: Signal<ElementRef<HTMLCanvasElement>|undefined> = viewChild<ElementRef<HTMLCanvasElement>>(
      FRAME_CANVAS_ELEMENT_OVERLAY,
  );

  private sanitizer = inject(DomSanitizer);
  readonly elementRef: ElementRef<HTMLElement> = inject(
      ElementRef<HTMLElement>,
  );
  private changeDetectorRef = inject(ChangeDetectorRef);
  private ngZone = inject(NgZone);

  constructor() {
    effect(() => {
      this.calls++;
      const currCall = this.calls;
      const isFetchingEntries = this.isFetchingEntries();
      if (isFetchingEntries) {
        new Timer(1000).sleepMs().then(() => {
          if (!this.isFetchingEntries() || currCall !== this.calls) {
            return;
          }
          this.showFetchingEntriesMessage = true;
          this.changeDetectorRef.detectChanges();
        });
      } else {
        this.showFetchingEntriesMessage = false;
        this.changeDetectorRef.detectChanges();
      }
    });

    effect(() => {
      const currentTraceEntries = this.currentTraceEntries();
      if (currentTraceEntries.length === 0) {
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
    });
  }

  readonly currentTraceEntries = input<readonly MediaBasedTraceEntry[]>([]);
  readonly titles = input<readonly string[]>([]);
  readonly forceMinimize = input<boolean>(false);
  readonly enableDoubleClick = input<boolean>(false);
  readonly isFetchingEntries = input<boolean>(false);
  readonly isInPlaybackMode = input<boolean>(false);

  readonly hasOneOrLessTitles = computed(() => {
    return this.titles().length <= 1;
  });

  private frameSize: Size = {width: 720, height: 1280};  // default for Flicker
  private frameSizeWorker: number|undefined;

  private calls = 0;

  ngOnDestroy() {
    this.clearFrameSizeWorker();
  }

  onResize() {
    this.updateMaxContainerSize();
  }

  onMinimizeButtonClick() {
    this.shouldMinimize = !this.shouldMinimize;
  }

  isMinimized(): boolean {
    return this.forceMinimize() || this.shouldMinimize;
  }

  hasImageToShow(): boolean {
    if (this.keepCanvasAlive) {
      return true;
    }
    const curr = this.currentTraceEntries().at(this.index);
    return curr !== undefined && curr.frame !== undefined;
  }

  hasVideoToShow(): boolean {
    const curr = this.currentTraceEntries().at(this.index);
    return (
        this.safeUrl !== undefined && curr !== undefined &&
        curr.frameData !== undefined);
  }

  getCurrentTime(): number|undefined {
    return this.currentTraceEntries().at(this.index)?.videoTimeSeconds;
  }

  onSelectChange(event: MatSelectChange) {
    this.index = event.value;
    this.keepCanvasAlive = false;
    this.tryUpdateSafeUrl();
    this.tryUpdateRenderedFrame();
    this.updateFrameSize();
    event.source.close();
    this.onOverlayMediaBasedTraceChange.emit(this.index);
  }

  onOverlayDoubleClicked() {
    if (this.enableDoubleClick()) {
      this.onSetAsActiveTimeline();
    }
  }

  onSetAsActiveTimeline() {
    if (!this.isInPlaybackMode()) {
      this.onSetActiveTrace.emit(this.index);
    }
  }

  onVideoSeeked() {
    this.keepCanvasAlive = false;
    this.changeDetectorRef.detectChanges();
  }

  private tryUpdateRenderedFrame() {
    const canvasElement = this.canvasElement();
    if (!canvasElement) {
      return;
    }
    const entry = this.currentTraceEntries().at(this.index);
    if (!entry?.frame) {
      return;
    }
    const canvas = canvasElement.nativeElement;
    entry.frame.tryDrawOnCanvas(canvas);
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
    if (video && video.readyState > 0) {
      this.frameSize = {
        width: video.videoWidth,
        height: video.videoHeight,
      };
      this.clearFrameSizeWorker();
      this.updateMaxContainerSize();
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
      const container = assertDefined(
          this.elementRef.nativeElement.querySelector<HTMLElement>(
              '.container'),
      );
      const maxHeight = window.innerHeight - 140;
      const headerHeight =
          this.elementRef.nativeElement.querySelector('.header')
              ?.clientHeight ??
          0;
      const maxWidth = Math.min(
          ((maxHeight - headerHeight) * this.frameSize.width) /
              this.frameSize.height,
          window.innerWidth,
      );
      container.style.maxWidth = `${maxWidth}px`;
      this.changeDetectorRef.detectChanges();
    });
  }

  private clearFrameSizeWorker() {
    window.clearInterval(this.frameSizeWorker);
    this.frameSizeWorker = undefined;
  }

  private tryUpdateSafeUrl() {
    const curr = this.currentTraceEntries().at(this.index);
    if (curr !== undefined && curr.frameData !== undefined) {
      this.safeUrl = this.sanitizer.bypassSecurityTrustUrl(URL.createObjectURL(curr.frameData));
      this.changeDetectorRef.detectChanges();
      this.resetFrameSizeWorker();
    }
  }
}

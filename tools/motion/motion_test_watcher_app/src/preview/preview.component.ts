import {
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewChild,
  ChangeDetectorRef,
  DestroyRef,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MotionGolden } from '../model/golden';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { NgIf } from '@angular/common';
import { PreviewService } from '../service/preview.service';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';

@Component({
  selector: 'app-preview',
  imports: [
    NgIf,
    FormsModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule
  ],
  templateUrl: './preview.component.html',
  styleUrl: './preview.component.css',
})
export class PreviewComponent implements OnInit, OnChanges, OnDestroy {
  private _frames: Array<string | number> | null = null;
  videoFrameIndices: number[] = [];
  private readonly destroyRef = inject(DestroyRef);

  constructor(
    private sanitizer: DomSanitizer,
    private previewService: PreviewService,
    private cdr: ChangeDetectorRef
  ) {}

  @Input() selectedGolden: MotionGolden | null = null;
  videoUrl: SafeResourceUrl | null = null;
  private lastUrl: string | undefined = undefined;

  public get frames(): Array<string | number> | null {
    return this._frames;
  }

  public set frames(value: Array<string | number> | null) {
    this._frames = value;
    this.cacheVideoFrames();
  }

  currentFrame: number | null = null;
  animationFrameId: number | null = null;
  playbackSpeed = 0.25;
  isPlaying: boolean = false;
  private isManualSeeking = false;

  // Hold-to-seek state
  private holdTimeoutId: any = null;
  private holdIntervalId: any = null;
  private currentHoldDelay = 200; // ms
  private readonly MIN_HOLD_DELAY = 32; // ms (~0.5x speed for 16ms frames)
  private readonly INITIAL_HOLD_DELAY = 200;
  private readonly ACCELERATION_FACTOR = 0.8;

  @ViewChild('videoPlayer')
  videoPlayer!: ElementRef<HTMLVideoElement>;

  ngOnInit(): void {
    this.previewService.frameCount$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((frames) => {
      this.frames = frames;
    });

    this.previewService.seekRequest$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((frameTime) => {
        if (this.videoFrameIndices.length > 0) {
          const frameIndex = this._frames?.findIndex(f =>
            f === frameTime || (Number(f) === Number(frameTime) && !isNaN(Number(f)))
          );

          if (frameIndex !== undefined && frameIndex !== -1) {
            const numericTime = typeof frameTime === 'number' ? frameTime : parseFloat(frameTime as string);
            const timeInSeconds = !isNaN(numericTime) ? (numericTime / 1000) : this.getFrameTime(frameIndex);
            this.performManualSeek(timeInSeconds, frameIndex);
          }
        }
      });
  }

  ngOnDestroy(): void {
    this.stopUpdateLoop();
    this.stopHoldToSeek();
  }

  onPlay(): void {
    this.isPlaying = true;
    this.startUpdateLoop();
    this.setPlaybackSpeed();
    this.cdr.detectChanges();
  }

  onPause(): void {
    this.isPlaying = false;
    this.stopUpdateLoop();
    this.cdr.detectChanges();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['selectedGolden']) {
      const currentGolden: MotionGolden | null = changes['selectedGolden'].currentValue;
      const newUrl = currentGolden?.videoUrl;

      if (newUrl !== this.lastUrl) {
        this.lastUrl = newUrl;
        this.videoUrl = newUrl ? this.sanitizer.bypassSecurityTrustResourceUrl(newUrl) : null;
        this.currentFrame = null;
        this.cdr.detectChanges();
      }
    }
  }

  private cacheVideoFrames() {
    if (!this._frames) {
      this.videoFrameIndices = [];
      return;
    }
    this.videoFrameIndices = this._frames
      .map((frame, index) => (typeof frame === 'number' ? index : -1))
      .filter((index) => index !== -1);
  }

  private startUpdateLoop() {
    this.stopUpdateLoop();
    const update = () => {
      this.calculateCurrentFrame();
      this.animationFrameId = requestAnimationFrame(update);
    };
    this.animationFrameId = requestAnimationFrame(update);
  }

  private stopUpdateLoop() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private getFrameTime(index: number): number {
    if (!this._frames) return 0;
    const frame = this._frames[index];
    if (typeof frame === 'number') {
      return frame / 1000;
    }
    return 0;
  }

  calculateCurrentFrame() {
    if (this.isManualSeeking) return;

    if (this.videoPlayer && this.videoPlayer.nativeElement && this._frames && this.videoFrameIndices.length > 0) {
      const video = this.videoPlayer.nativeElement;
      const currentTime = video.currentTime;

      let closestIndex = this.videoFrameIndices[0];
      let minDiff = Math.abs(this.getFrameTime(closestIndex) - currentTime);

      for (const index of this.videoFrameIndices) {
        const diff = Math.abs(this.getFrameTime(index) - currentTime);
        if (diff < minDiff) {
          minDiff = diff;
          closestIndex = index;
        }
      }

      if (this.currentFrame !== closestIndex) {
        this.currentFrame = closestIndex;
        const actualFrameValue = this._frames[this.currentFrame];
        if (typeof actualFrameValue === 'number') {
          this.previewService.setCurrentFrameFromView(actualFrameValue);
        }
      }
    }
  }

  goToStart() {
    this.performManualSeek(0, this.videoFrameIndices[0]);
  }

  private performManualSeek(time: number, frameIndex: number) {
    if (this.videoPlayer && this.videoPlayer.nativeElement && frameIndex !== undefined) {
      const video = this.videoPlayer.nativeElement;
      this.isManualSeeking = true;
      video.currentTime = time;
      this.syncUIWithFrame(frameIndex);

      // Smaller timeout for manual seeking to improve responsiveness
      setTimeout(() => {
        this.isManualSeeking = false;
      }, 100);
    }
  }

  private syncUIWithFrame(frameIndex: number) {
    if (this._frames && frameIndex !== undefined) {
      this.currentFrame = frameIndex;
      const actualFrameValue = this._frames[frameIndex];
      if (typeof actualFrameValue === 'number') {
        this.previewService.setCurrentFrameFromView(actualFrameValue);
      }
    }
  }

  togglePlayPause() {
    if (this.videoPlayer && this.videoPlayer.nativeElement) {
      const video = this.videoPlayer.nativeElement;
      if (video.paused) {
        video.playbackRate = Number(this.playbackSpeed);
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }
  }

  startHoldToSeek(direction: 'forward' | 'backward') {
    this.stopHoldToSeek();

    // Initial action
    if (direction === 'forward') {
      this.stepForward();
    } else {
      this.stepBackward();
    }

    this.currentHoldDelay = this.INITIAL_HOLD_DELAY;

    this.holdTimeoutId = setTimeout(() => {
      this.runHoldInterval(direction);
    }, 500); // 500ms delay before auto-stepping starts
  }

  private runHoldInterval(direction: 'forward' | 'backward') {
    const step = () => {
      if (direction === 'forward') {
        this.stepForward();
      } else {
        this.stepBackward();
      }

      // Accelerate
      this.currentHoldDelay = Math.max(this.MIN_HOLD_DELAY, this.currentHoldDelay * this.ACCELERATION_FACTOR);

      this.holdIntervalId = setTimeout(step, this.currentHoldDelay);
    };

    this.holdIntervalId = setTimeout(step, this.currentHoldDelay);
  }

  stopHoldToSeek() {
    if (this.holdTimeoutId) {
      clearTimeout(this.holdTimeoutId);
      this.holdTimeoutId = null;
    }
    if (this.holdIntervalId) {
      clearTimeout(this.holdIntervalId);
      this.holdIntervalId = null;
    }
  }

  stepBackward() {
    if (this.videoPlayer && this.videoPlayer.nativeElement && this.currentFrame !== null && this.videoFrameIndices.length > 0) {
      const currentIndexInVideo = this.videoFrameIndices.indexOf(this.currentFrame);
      if (currentIndexInVideo > 0) {
        const targetIndex = this.videoFrameIndices[currentIndexInVideo - 1];
        this.performManualSeek(this.getFrameTime(targetIndex), targetIndex);
      }
    }
  }

  setPlaybackSpeed() {
    if (this.videoPlayer && this.videoPlayer.nativeElement) {
      this.videoPlayer.nativeElement.playbackRate = Number(this.playbackSpeed);
    }
  }

  stepForward() {
    if (this.videoPlayer && this.videoPlayer.nativeElement && this.currentFrame !== null && this.videoFrameIndices.length > 0) {
      const currentIndexInVideo = this.videoFrameIndices.indexOf(this.currentFrame);
      if (currentIndexInVideo !== -1 && currentIndexInVideo < this.videoFrameIndices.length - 1) {
        const targetIndex = this.videoFrameIndices[currentIndexInVideo + 1];
        this.performManualSeek(this.getFrameTime(targetIndex), targetIndex);
      }
    }
  }

  goToEnd() {
    if (this.videoPlayer && this.videoPlayer.nativeElement && this.videoFrameIndices.length > 0) {
      const video = this.videoPlayer.nativeElement;
      this.performManualSeek(video.duration, this.videoFrameIndices[this.videoFrameIndices.length - 1]);
    }
  }
}

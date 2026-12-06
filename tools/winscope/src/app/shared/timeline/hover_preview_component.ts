/*
 * Copyright (C) 2026 The Android Open Source Project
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

import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import {HoverPositionUpdate} from '@app/shared/timeline/mini_timeline/mini_timeline_component';
import {assertDefined} from '@common/assert';
import {MediaBasedTraceEntry} from '@trace/media_based/media_based_trace_entry';
import {SeekDirection} from '@trace/media_based/seek_direction';
import {Thumbnail} from '@trace/media_based/thumbnail';
import {Trace} from '@trace_api/trace';
import {findCorrespondingEntry} from '@trace_api/trace_entry_finder';
import {TracePosition} from '@trace_api/trace_position';

@Component({
  selector: 'hover-preview',
  standalone: true,
  templateUrl: './hover_preview_component.ng.html',
  host: {
    '[style.bottom.px]': 'bottomStyle()',
    '[style.left]': 'leftStyle()',
    '[style.transform]': 'transformStyle()',
    '[style.display]': 'displayStyle()',
    '[style.width]': "'max-content'",
  },
})
export class HoverPreviewComponent {
  readonly expanded = input<boolean>(false);
  readonly thumbnail = input<Thumbnail | undefined>();
  readonly currentScreenRecordingTrace = input<
    Trace<MediaBasedTraceEntry> | undefined
  >();
  readonly bottomOffsetElement = input<HTMLElement | undefined>();

  // Used for instantaneous css adjustment for smooth UX.
  readonly hoverPosition = signal<HoverPositionUpdate | undefined>(undefined);
  readonly hoverSeekDirection = signal<SeekDirection>(SeekDirection.FORWARDS);
  readonly thumbnailDrawn = signal(false);
  readonly showSlowFrameLoadingBanner = signal(false);

  // Used for video thumbnail updates to prevent stall.
  private readonly hoverPositionDebounced = signal<
    HoverPositionUpdate | undefined
  >(undefined);

  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly leftStyle = computed(() => {
    const hoverPosition = this.hoverPosition();
    if (hoverPosition === undefined) return '0';
    return `min(${hoverPosition.posX}px, calc(100vw - ${this.element.clientWidth / 2}px))`;
  });

  protected readonly transformStyle = computed(() => {
    const hoverPosition = this.hoverPosition();
    if (hoverPosition === undefined) return 'none';
    return `translateX(max(-${hoverPosition.posX}px, -50%))`;
  });

  protected readonly displayStyle = computed(() => {
    return this.hoverPosition() !== undefined ? null : 'none';
  });

  protected readonly bottomStyle = computed(() => {
    this.hoverPosition(); // recalculate when hover position changes
    const el = this.bottomOffsetElement();
    return (el ? el.clientHeight : 0) + 4;
  });

  private get element(): HTMLElement {
    return this.hostElement.nativeElement;
  }

  private hoverDebounceTimeoutId: NodeJS.Timeout | undefined = undefined;
  private slowFrameTimeoutId: NodeJS.Timeout | undefined = undefined;

  onHoverPositionUpdate(update: HoverPositionUpdate | undefined) {
    clearTimeout(this.hoverDebounceTimeoutId);
    const prevPos = this.hoverPosition()?.posX;
    if (update && prevPos !== undefined && update.posX !== prevPos) {
      this.hoverSeekDirection.set(
        update.posX < prevPos
          ? SeekDirection.BACKWARDS
          : SeekDirection.FORWARDS,
      );
    }
    this.hoverPosition.set(update);
    if (!update || this.isFrameCached(update)) {
      this.hoverPositionDebounced.set(update);
    } else {
      this.hoverDebounceTimeoutId = setTimeout(() => {
        this.hoverPositionDebounced.set(update);
      }, 35);
    }
  }

  private isFrameCached(update: HoverPositionUpdate): boolean {
    const trace = this.currentScreenRecordingTrace();
    const thumbnail = this.thumbnail();
    if (!trace || !thumbnail) {
      return false;
    }
    const entry = findCorrespondingEntry(
      trace,
      TracePosition.fromTimestamp(update.ts),
    );
    return entry ? thumbnail.isFrameCached(entry.getIndex()) : false;
  }

  readonly thumbnailVideo = resource({
    params: () => {
      const hoverPos = this.hoverPositionDebounced();
      const trace = this.currentScreenRecordingTrace();
      const thumbnail = this.thumbnail();
      if (hoverPos?.ts !== undefined && trace && thumbnail) {
        const entry = findCorrespondingEntry(
          trace,
          TracePosition.fromTimestamp(hoverPos.ts),
        );
        return entry
          ? {
              index: entry.getIndex(),
              ts: hoverPos.ts,
              direction: this.hoverSeekDirection(),
              thumbnail,
            }
          : undefined;
      }
      return undefined;
    },
    loader: async ({params, abortSignal}) => {
      if (!params) {
        return false;
      }
      const canvas =
        this.element.querySelector<HTMLCanvasElement>('#thumbnail-video');
      if (!canvas) {
        return false;
      }
      await params.thumbnail.drawFrame(canvas, params.index, params.direction);
      if (abortSignal.aborted) {
        return false;
      }
      this.thumbnailDrawn.set(true);
      return true;
    },
  });

  readonly thumbnailDimensions = resource({
    params: () => this.thumbnail(),
    loader: async ({params: thumbnail}) => {
      if (!thumbnail) {
        return undefined;
      }
      const width = await thumbnail.getThumbWidth();
      const height = await thumbnail.getThumbHeight();
      return {
        width: `${width}px`,
        height: `${height}px`,
      };
    },
  });

  readonly hasVideoThumbnail = computed(() => this.thumbnail() !== undefined);
  readonly hasThumbnailToDraw = computed(() => {
    return this.thumbnailDrawn() || this.thumbnailVideo.value() === true;
  });

  readonly makeHoverTsValue = computed(() => {
    const ts = this.hoverPosition()?.ts;
    if (ts === undefined) {
      return '';
    }
    const formatted = ts.format();
    const lastPart = formatted.split(' ').at(-1);
    if (lastPart === 'ns') {
      return formatted;
    }
    return assertDefined(lastPart);
  });

  constructor() {
    effect(() => {
      const hoverPos = this.hoverPosition();
      const trace = this.currentScreenRecordingTrace();
      if (this.slowFrameTimeoutId) {
        clearTimeout(this.slowFrameTimeoutId);
      }
      this.showSlowFrameLoadingBanner.set(false);
      if (!trace || !hoverPos) {
        return;
      }
      this.slowFrameTimeoutId = setTimeout(() => {
        if (!this.hasThumbnailToDraw()) {
          this.showSlowFrameLoadingBanner.set(true);
        }
      }, 250);
    });

    effect(() => {
      if (this.hasThumbnailToDraw()) {
        this.showSlowFrameLoadingBanner.set(false);
        if (this.slowFrameTimeoutId) {
          clearTimeout(this.slowFrameTimeoutId);
        }
      }
    });

    effect(() => {
      this.currentScreenRecordingTrace();
      this.thumbnailDrawn.set(false);
    });
  }
}

/*
 * Copyright 2026 Google LLC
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

import { Injectable } from '@angular/core';
import { BehaviorSubject, Subject, Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class PreviewService {
  private frameCountSource = new BehaviorSubject<Array<string | number> | null>(null);
  frameCount$ = this.frameCountSource.asObservable();
  updateFrames(frames: Array<string | number> | null) {
    this.frameCountSource.next(frames);
  }

  private currentFrameFromView = new BehaviorSubject<string | number | null>(null);

  /**
   * Safely normalizes values to numbers for legacy consumers (under src/timeline/)
   * to completely prevent runtime string-assignment or NaN calculation failures.
   */
  currentFrameFromView$: Observable<number | null> = this.currentFrameFromView.asObservable().pipe(
    map(frame => {
      if (frame === null) return null;
      const parsed = typeof frame === 'number' ? frame : parseFloat(frame);
      return isNaN(parsed) ? 0 : parsed;
    })
  );

  /**
   * Exposes the raw frame labels (e.g. 'before', 'after') to consumers
   * to support perfect snap placement on non-numeric or custom columns.
   */
  rawCurrentFrameFromView$: Observable<string | number | null> = this.currentFrameFromView.asObservable();

  setCurrentFrameFromView(frame: string | number | null) {
    this.currentFrameFromView.next(frame);
  }

  private seekRequestSource = new Subject<string | number>();
  seekRequest$ = this.seekRequestSource.asObservable();
  requestSeek(frame: string | number) {
    this.seekRequestSource.next(frame);
  }

  private showMarker = new BehaviorSubject<boolean>(false);
  showMarker$ = this.showMarker.asObservable();
  setShowMarker(showMarker: boolean){
    this.showMarker.next(showMarker);
  }

  private hoverFrame = new BehaviorSubject<string | number | null>(null);
  hoverFrame$ = this.hoverFrame.asObservable();
  setHoverFrame(frame: string | number | null) {
    this.hoverFrame.next(frame);
  }
}

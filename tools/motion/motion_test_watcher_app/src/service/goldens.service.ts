/*
 * Copyright 2024 Google LLC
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

import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Inject, Injectable, InjectionToken } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

import { GerritLinkPair, MotionGolden, MotionGoldenData, PresubmitTest, PresubmitTestResponse, DataSource } from '../model/golden';
import { TestResult } from '../model/enums';
import { RecordedMotion } from '../model/recorded-motion';
import { Timeline } from '../model/timeline';
import { VideoSource } from '../model/video-source';
import { checkNotNull } from '../util/preconditions';
import { recordedFeatureFactory } from '../model/feature';
import { ErrorService } from './error.service';
import { Error as AppError } from '../model/error';
import { ApiResponse, BatchUpdateResult, UpdateResult } from '../model/api-response';

export const ACCESS_TOKEN = new InjectionToken<string>('token');
export const SERVICE_PORT = new InjectionToken<string>('port');

@Injectable({ providedIn: 'root' })
export class GoldensService {
  private serverRoot: string;
  private defaultHeaders: { [header: string]: string };

  constructor(
    private readonly http: HttpClient,
    private readonly errorService: ErrorService,
    @Inject(ACCESS_TOKEN) config: string,
    @Inject(SERVICE_PORT) port: string
  ) {
    this.serverRoot = `http://localhost:${port}`;
    this.defaultHeaders = {
      'Golden-Access-Token': config,
    };
  }

  loadRecordedMotion(golden: MotionGolden): Observable<RecordedMotion> {
    const videoUrl = checkNotNull(golden.videoUrl);
    return this.getActualGoldenData(golden).pipe(
      map((data) => {
        const timeline = new Timeline(data.frame_ids);
        const videoSource = new VideoSource(videoUrl, timeline);
        const features = data.features.map((it) => recordedFeatureFactory(it));

        return new RecordedMotion(videoSource, timeline, features);
      })
    );
  }

  getPresubmitTestArtifacts(invocation_id: string, page_token?: string): Observable<PresubmitTestResponse> {
    const url = `${this.serverRoot}/service/presubmit/tests`;
    return this.http
      .post<ApiResponse<PresubmitTestResponse>>(
        url,
        { invocation_id, page_token },
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, { tests: [], nextPageToken: undefined }, url)),
        catchError(this.handleError<PresubmitTestResponse>('getPresubmitTestArtifacts', url))
      );
  }

  getPresubmitTestArtifactsForTestName(resource_id: string): Observable<MotionGolden | null> {
    const url = `${this.serverRoot}/service/presubmit/artifact`;
    return this.http
      .post<ApiResponse<MotionGolden>>(
        url,
        { resource_id },
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, null, url)),
        catchError(this.handleError<MotionGolden | null>('getPresubmitTestArtifactsForTestName', url))
      );
  }

  getActualGoldenData(golden: MotionGolden): Observable<MotionGoldenData> {
    const url = golden.actualUrl;
    return this.http
      .get<MotionGoldenData>(url, {
        headers: this.defaultHeaders,
      })
      .pipe(
        catchError(this.handleError<MotionGoldenData>('getActualGoldenData', url))
      );
  }

  getExpectedGoldenData(golden: MotionGolden): Observable<MotionGoldenData> {
    const url = golden.expectedUrl;
    return this.http
      .get<MotionGoldenData>(url, {
        headers: this.defaultHeaders,
      })
      .pipe(
        catchError(this.handleError<MotionGoldenData>('getExpectedGoldenData', url))
      );
  }

  refreshGoldens(clear: boolean): Observable<MotionGolden[]> {
    const url = `${this.serverRoot}/service/goldens/refresh`;
    return this.http
      .post<ApiResponse<MotionGolden[]>>(
        url,
        { clear },
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, [], url)),
        catchError(this.handleError<MotionGolden[]>('refreshGoldens', url))
      );
  }

  switchMode(mode: string): Observable<MotionGolden[] | PresubmitTest[]> {
    const url = `${this.serverRoot}/service/config/mode`;
    return this.http
      .post<ApiResponse<MotionGolden[] | PresubmitTest[]>>(
        url,
        { mode },
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, [], url)),
        catchError(this.handleError<MotionGolden[] | PresubmitTest[]>('switchMode', url))
      );
  }

  updateGolden(golden: MotionGolden): Observable<UpdateResult | null> {
    const url = `${this.serverRoot}/service/goldens/update?id=${golden.id}`;
    return this.http
      .put<ApiResponse<UpdateResult>>(
        url,
        {},
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, null, url)),
        catchError(this.handleError<UpdateResult | null>('updateGolden', url))
      );
  }

  updateSelectedGoldens(selectedGoldenIds: string[]): Observable<BatchUpdateResult | null> {
    const url = `${this.serverRoot}/service/goldens/batch-update`;
    return this.http
      .put<ApiResponse<BatchUpdateResult>>(
        url,
        { selectedGoldenIds },
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, null, url)),
        catchError(this.handleError<BatchUpdateResult | null>('updateSelectedGoldens', url))
      );
  }

  getTestModes(): Observable<string[]> {
    const url = `${this.serverRoot}/service/config/modes`;
    return this.http
      .get<ApiResponse<string[]>>(
        url,
        { headers: this.getHeaders() }
      )
      .pipe(
        map(response => this.unwrapResponse(response, [], url)),
        catchError(this.handleError<string[]>('getTestModes', url))
      );
  }

  fetchGerritGoldens(linkPairs: GerritLinkPair[]): Observable<MotionGolden[]> {
    const url = `${this.serverRoot}/service/gerrit/goldens`;
    return this.http.post<ApiResponse<MotionGolden[]>>(
      url,
      { linkPairs },
      { headers: this.getHeaders() }
    ).pipe(
      map(response => this.unwrapResponse(response, [], url)),
      catchError(this.handleError<MotionGolden[]>('fetchGerritGoldens', url))
    );
  }

  getGerritData(leftLink: string, rightLink: string): Observable<MotionGolden[]> {
    return this.fetchGerritGoldens([{ linkLeft: leftLink, linkRight: rightLink }]);
  }

  fetchCodeSearchGoldens(urlPath: string): Observable<MotionGolden[]> {
    const url = `${this.serverRoot}/service/codesearch/goldens`;
    return this.http.post<ApiResponse<MotionGolden[]>>(
      url,
      { url: urlPath },
      { headers: this.getHeaders() }
    ).pipe(
      map(response => {
        const items = this.unwrapResponse(response, [], url);
        return items.map((item: any) => {
          const data: MotionGoldenData = {
            frame_ids: item.frame_ids,
            features: item.features
          };
          return {
            id: item.goldenName,
            label: item.goldenName,
            testMethodName: item.goldenName,
            testClassName: 'CodeSearch',
            testTime: new Date().toISOString(),
            result: TestResult.Passed,
            dataSource: DataSource.CODESEARCH,
            actualData: data,
            expectedData: data,
            actualUrl: '',
            expectedUrl: '',
            goldenRepoPath: '',
            videoUrl: undefined,
            goldenName: item.goldenName
          } as MotionGolden;
        });
      }),
      catchError(this.handleError<MotionGolden[]>('fetchCodeSearchGoldens', url))
    );
  }

  private getHeaders(): HttpHeaders {
    return new HttpHeaders({
      ...this.defaultHeaders,
      'Content-Type': 'application/json',
    });
  }

  private unwrapResponse<T>(response: ApiResponse<T>, fallback: T, url?: string): T {
    if (response.success && response.data !== undefined) {
      return response.data;
    }
    if (response.success === false) {
      const errorMsg = response.error || 'API operation failed without error description';
      const errorWithUrl = new Error(errorMsg) as Error & { url?: string; status?: number };
      if (url) {
        errorWithUrl.url = url;
      }
      errorWithUrl.status = 400; // Bad Request/Logical API error fallback
      throw errorWithUrl;
    }
    return fallback;
  }

  private handleError<T>(operation = 'operation', urlContext?: string) {
    return (error: any): Observable<T> => {
      console.error(`${operation} failed:`, error);
      const url = urlContext || error?.url || 'unknown URL';
      if (error?.status === 0) {
        this.showNoServerError(url);
      } else {
        const backendMsg = error?.error?.message || error?.error;
        const fallbackMsg = error?.message || 'Unknown error';
        const msg = typeof backendMsg === 'string' ? backendMsg : fallbackMsg;

        const isGenericHttpError = typeof msg === 'string' && msg.includes('Http failure response');
        const apiError: AppError = {
          displayDuration: 5000,
          statusCode: error?.status ?? 400,
          message: isGenericHttpError
            ? `${operation} failed: ${msg}`
            : `${operation} failed for ${url}: ${msg}`
        };
        this.errorService.handleError(apiError);
      }
      return throwError(() => error);
    };
  }

  private showNoServerError(url: string) {
    const serverError: AppError = {
      statusCode: 0,
      message: `Server is not connected (failed to reach ${url}). Run the server and try again.`
    };
    this.errorService.handleError(serverError);
  }
}

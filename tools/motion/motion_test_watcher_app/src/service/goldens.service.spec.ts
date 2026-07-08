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

import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { GoldensService, ACCESS_TOKEN, SERVICE_PORT } from './goldens.service';
import { ErrorService } from './error.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiResponse } from '../model/api-response';
import { firstValueFrom } from 'rxjs';

describe('GoldensService', () => {
  let service: GoldensService;
  let httpMock: HttpTestingController;
  let mockErrorService: jasmine.SpyObj<ErrorService>;
  let mockSnackBar: jasmine.SpyObj<MatSnackBar>;

  const mockPort = '8080';
  const mockToken = 'test-token';

  beforeEach(() => {
    mockErrorService = jasmine.createSpyObj('ErrorService', ['handleError']);
    mockSnackBar = jasmine.createSpyObj('MatSnackBar', ['open']);

    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        GoldensService,
        { provide: ErrorService, useValue: mockErrorService },
        { provide: MatSnackBar, useValue: mockSnackBar },
        { provide: ACCESS_TOKEN, useValue: mockToken },
        { provide: SERVICE_PORT, useValue: mockPort }
      ]
    });

    service = TestBed.inject(GoldensService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should unwrap success response correctly', async () => {
    const mockModes = ['mode1', 'mode2'];
    const mockApiResponse: ApiResponse<string[]> = {
      success: true,
      data: mockModes
    };

    const modesPromise = firstValueFrom(service.getTestModes());

    const req = httpMock.expectOne('http://localhost:8080/service/config/modes');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Golden-Access-Token')).toBe(mockToken);
    req.flush(mockApiResponse);

    const modes = await modesPromise;
    expect(modes).toEqual(mockModes);
  });

  it('should attach url to thrown error and delegate to errorService on logical API failure', async () => {
    const mockApiResponse: ApiResponse<string[]> = {
      success: false,
      error: 'Logical API Failure'
    };

    const modesPromise = firstValueFrom(service.getTestModes());

    const req = httpMock.expectOne('http://localhost:8080/service/config/modes');
    req.flush(mockApiResponse);

    try {
      await modesPromise;
      fail('Should have failed with error');
    } catch (err: any) {
      // Assert that the context url property and fallback status 400 is successfully attached
      expect(err.url).toBe('http://localhost:8080/service/config/modes');
      expect(err.status).toBe(400);
      expect(err.message).toBe('Logical API Failure');
      expect(mockErrorService.handleError).toHaveBeenCalledWith(
        jasmine.objectContaining({
          statusCode: 400,
          message: jasmine.stringMatching(/Logical API Failure/)
        })
      );
    }
  });

  it('should handle physical connection/http errors via handleError', async () => {
    const modesPromise = firstValueFrom(service.getTestModes());

    const req = httpMock.expectOne('http://localhost:8080/service/config/modes');
    req.flush('Error', { status: 500, statusText: 'Internal Server Error' });

    try {
      await modesPromise;
      fail('Should have failed with error');
    } catch (err) {
      expect(mockErrorService.handleError).toHaveBeenCalledWith(
        jasmine.objectContaining({
          statusCode: 500,
          message: jasmine.stringMatching(/http:\/\/localhost:8080\/service\/config\/modes/)
        })
      );
    }
  });

  it('should throw fallback error description when success is false but error is missing', async () => {
    const mockApiResponse: ApiResponse<string[]> = {
      success: false
    };

    const modesPromise = firstValueFrom(service.getTestModes());
    const req = httpMock.expectOne('http://localhost:8080/service/config/modes');
    req.flush(mockApiResponse);

    try {
      await modesPromise;
      fail('Should have failed');
    } catch (err: any) {
      expect(err.message).toBe('API operation failed without error description');
    }
  });

  it('should prioritize specific backend error message and avoid URL duplication on generic failures', async () => {
    const modesPromise = firstValueFrom(service.getTestModes());
    const req = httpMock.expectOne('http://localhost:8080/service/config/modes');
    req.flush({ message: 'Custom Backend Error' }, { status: 500, statusText: 'Server Error' });

    try {
      await modesPromise;
      fail('Should have failed');
    } catch (err: any) {
      expect(mockErrorService.handleError).toHaveBeenCalledWith(
        jasmine.objectContaining({
          statusCode: 500,
          message: 'getTestModes failed for http://localhost:8080/service/config/modes: Custom Backend Error'
        })
      );
    }
  });
});

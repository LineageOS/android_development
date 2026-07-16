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

import { retry, maxAttempts, NonRetryableError } from './retry';

describe('retry utility', () => {
  it('should return value on success first try without retrying', async () => {
    const spy = jasmine.createSpy('code').and.returnValue(Promise.resolve('success'));
    const result = await retry(spy);
    expect(result).toBe('success');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('should retry up to 3 times by default on transient failures and then fail', async () => {
    const spy = jasmine.createSpy('code').and.returnValue(Promise.reject(new Error('Transient error')));
    try {
      await retry(spy, {
        delay: () => Promise.resolve(), // fast retry
      });
      fail('should have thrown error');
    } catch (e: any) {
      expect(e.message).toBe('Transient error');
      expect(spy).toHaveBeenCalledTimes(3);
    }
  });

  it('should retry twice and succeed on third try', async () => {
    let attempts = 0;
    const code = async () => {
      attempts++;
      if (attempts < 3) {
        throw new Error('Transient error');
      }
      return 'success';
    };

    const result = await retry(code, {
      delay: () => Promise.resolve(), // fast retry
    });

    expect(result).toBe('success');
    expect(attempts).toBe(3);
  });

  it('should not retry if a NonRetryableError is thrown', async () => {
    const spy = jasmine.createSpy('code').and.returnValue(Promise.reject(new NonRetryableError('Permanent error')));
    try {
      await retry(spy);
      fail('should have thrown error');
    } catch (e: any) {
      expect(e instanceof NonRetryableError).toBeTrue();
      expect(e.message).toBe('Permanent error');
      expect(spy).toHaveBeenCalledTimes(1);
    }
  });

  it('should honor custom shouldRetry logic', async () => {
    const spy = jasmine.createSpy('code').and.returnValue(Promise.reject(new Error('Transient error')));
    const customShouldRetry = jasmine.createSpy('shouldRetry').and.callFake((attempt: number) => attempt < 1); // retry only once

    try {
      await retry(spy, {
        shouldRetry: customShouldRetry,
        delay: () => Promise.resolve(),
      });
      fail('should have thrown error');
    } catch (e: any) {
      expect(e.message).toBe('Transient error');
      expect(spy).toHaveBeenCalledTimes(2);
      expect(customShouldRetry).toHaveBeenCalledTimes(2);
    }
  });

  it('should trigger attemptFailed callback', async () => {
    const spy = jasmine.createSpy('code').and.returnValue(Promise.reject(new Error('Error')));
    const attemptFailedSpy = jasmine.createSpy('attemptFailed').and.returnValue(Promise.resolve());

    try {
      await retry(spy, {
        shouldRetry: maxAttempts(2),
        delay: () => Promise.resolve(),
        attemptFailed: attemptFailedSpy,
      });
      fail('should have thrown error');
    } catch (e: any) {
      expect(spy).toHaveBeenCalledTimes(2);
      expect(attemptFailedSpy).toHaveBeenCalledTimes(2);
    }
  });
});

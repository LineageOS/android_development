/*
 * Copyright (C) 2023 The Android Open Source Project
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

/**
 * Waits for a spy to be called a certain number of times.
 *
 * @param spy The spy to wait for.
 * @param times The number of times to wait for the spy to be called.
 * @param checks An optional function to call when the spy is called.
 * @param timeout The timeout in milliseconds.
 * @return A promise that resolves when the spy is called the specified number
 *     of times.
 * @throws Error if the spy is not called the specified number of times within
 *     the timeout.
 */
export async function waitToBeCalled(
    spy: jasmine.Spy,
    times: number = 1,
    checks?: () => Promise<void>,
    timeout = 10000,
) {
  return new Promise<void>((resolve, reject) => {
    let called = spy.calls.count();
    if (called >= times) {
      if (checks) {
        checks().then(() => resolve());
      } else {
        resolve();
      }
      return;
    }
    spy.and.callThrough().and.callFake(() => {
      called++;
      if (called === times) {
        if (checks) {
          checks().then(() => resolve());
        } else {
          resolve();
        }
      }
    });

    setTimeout(
        () => reject(`not called ${times} times within ${timeout}ms`),
        timeout,
    );
  });
}

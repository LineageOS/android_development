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

import {Store} from './store';

/**
 * A persistent store implementation that uses localStorage to store data.
 */
export class PersistentStore implements Store {
  /**
   * Adds a key-value pair to the store.
   *
   * @param key The key of the key-value pair.
   * @param value The value of the key-value pair.
   */
  add(key: string, value: string) {
    window.localStorage.setItem(key, value);
  }

  /**
   * Gets the value associated with the given key.
   *
   * @param key The key of the key-value pair.
   * @return The value associated with the key, or undefined if the key is not
   *     found.
   */
  get(key: string): string | undefined {
    return window.localStorage.getItem(key) ?? undefined;
  }

  /**
   * Clears all key-value pairs from the store that match the given key
   * substring.
   *
   * @param keySubstring The key substring to match.
   */
  clear(keySubstring: string) {
    Object.keys(window.localStorage).forEach((key) => {
      if (key.includes(keySubstring)) {
        window.localStorage.removeItem(key);
      }
    });
  }
}

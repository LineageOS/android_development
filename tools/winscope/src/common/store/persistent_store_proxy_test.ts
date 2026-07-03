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

import {InMemoryStorage} from './in_memory_storage';
import {createPersistentStoreProxy, UPDATE_STORE_STATE} from './persistent_store_proxy';

describe('PersistentStoreProxy', () => {
  let mockStorage: InMemoryStorage;

  beforeEach(() => {
    mockStorage = new InMemoryStorage();
  });

  it('uses defaults when no store is available', () => {
    const defaultValues = {
      key1: 'value',
      key2: true,
    };
    const storeObject = createPersistentStoreProxy(
        'storeKey',
        defaultValues,
        mockStorage,
    );

    expect(storeObject.key1).toBe('value');
    expect(storeObject.key2).toBeTrue();
  });

  it('can update properties using update', () => {
    const defaultValues = {
      key1: 'value',
      key2: true,
    };
    const storeObject = createPersistentStoreProxy(
        'storeKey',
        defaultValues,
        mockStorage,
    );

    storeObject[UPDATE_STORE_STATE]({
      key1: 'someOtherValue',
      key2: false,
    });
    expect(storeObject.key1).toBe('someOtherValue');
    expect(storeObject.key2).toBeFalse();
  });

  it('uses explicitly set store data on new instances', () => {
    const defaultValues = {
      key1: 'value',
      key2: true,
    };
    const storeObject = createPersistentStoreProxy(
        'storeKey',
        defaultValues,
        mockStorage,
    );
    storeObject[UPDATE_STORE_STATE]({
      key1: 'someOtherValue',
      key2: false,
    });

    const newStoreObject = createPersistentStoreProxy(
        'storeKey',
        defaultValues,
        mockStorage,
    );
    expect(newStoreObject.key1).toBe('someOtherValue');
    expect(newStoreObject.key2).toBeFalse();
  });

  it('can update nested configs by replacement', () => {
    const defaultValues = {
      key1: 'value',
      key2: {
        key3: true,
      },
    };
    const storeObject = createPersistentStoreProxy(
        'storeKey',
        defaultValues,
        mockStorage,
    );
    expect(storeObject.key2.key3).toBeTrue();

    storeObject[UPDATE_STORE_STATE]({
      key1: 'value',
      key2: {
        key3: false,
      },
    });
    expect(storeObject.key2.key3).toBeFalse();
  });

  it('can update schema', () => {
    const schema1 = {
      key1: 'value1',
      key2: {
        key3: true,
      },
    };
    const storeObject1 = createPersistentStoreProxy(
        'storeKey',
        schema1,
        mockStorage,
    );
    expect(storeObject1.key1).toBe('value1');
    expect(storeObject1.key2.key3).toBeTrue();

    storeObject1[UPDATE_STORE_STATE]({
      key1: 'someOtherValue',
      key2: {
        key3: false,
      },
    });

    const schema2 = {
      key1: {
        key3: 'value2',
      },
      key2: true,
    };
    const storeObject2 = createPersistentStoreProxy(
        'storeKey',
        schema2,
        mockStorage,
    );
    expect(storeObject2.key1.key3).toBe('value2');
    expect(storeObject2.key2).toBeTrue();
  });
});

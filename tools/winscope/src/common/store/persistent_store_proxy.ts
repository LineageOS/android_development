/*
 * Copyright (C) 2022 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import {Store} from './store';

/**
 * Symbol for updating the store state. Required to avoid clashes with a string
 * key for the store object.
 */
export const UPDATE_STORE_STATE = Symbol('updateStoreState');

/**
 * A proxy class that allows you to create objects that are backed by a
 * persistent store. The proxy will automatically save changes made to the
 * object to the store. It can be updated at the root level using the
 * UPDATE_STORE_STATE function.
 */
export type PersistentStoreProxy<T extends object> = T & {
  [UPDATE_STORE_STATE](newState: T): void;
};

class PersistentStoreProxyObject<T extends object> {
  private state: T;

  constructor(
    readonly key: string,
    defaultState: T,
    readonly storage: Store,
  ) {
    const storedState = JSON.parse(storage.get(key) ?? '{}', parseMap);
    this.state = mergeDeep({}, clone(defaultState)) as T;
    mergeDeepKeepingStructure(this.state, storedState);
  }

  get(): T {
    return this.state;
  }

  update(newState: T) {
    this.state = mergeDeep({}, clone(newState)) as T;
    this.storage.add(this.key, JSON.stringify(this.state, stringifyMap));
  }
}

/**
 * A proxy class that allows you to create objects that are backed by a
 * persistent store. The proxy will automatically save changes made to the
 * object to the store.
 */
export function createPersistentStoreProxy<T extends object>(
  key: string,
  defaultState: T,
  storage: Store,
): PersistentStoreProxy<T> {
  const storeObject = new PersistentStoreProxyObject<T>(
    key,
    defaultState,
    storage,
  );
  return wrapWithPersistentStoreProxy(
    key,
    storeObject.get(),
    storage,
    storeObject as unknown as PersistentStoreProxyObject<object>,
  ) as unknown as PersistentStoreProxy<T>;
}

function wrapWithPersistentStoreProxy<T extends object>(
  storeKey: string,
  object: T,
  storage: Store,
  storeObject: PersistentStoreProxyObject<object>,
  baseObject: object = object,
): T {
  const updatableProps: string[] = [];

  for (const [key, value] of Object.entries(object)) {
    if (
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      typeof value === 'number' ||
      value === undefined
    ) {
      if (!Array.isArray(object)) {
        updatableProps.push(key);
      }
    } else if (value !== null && typeof value === 'object') {
      (object as Record<string, unknown>)[key] = wrapWithPersistentStoreProxy(
        storeKey,
        value,
        storage,
        storeObject as unknown as PersistentStoreProxyObject<object>,
        baseObject,
      );
    }
  }
  const proxyObj = new Proxy(object, {
    get: (target: T, prop: string | symbol): unknown => {
      if (prop === UPDATE_STORE_STATE) {
        return (newState: object) => {
          storeObject.update(newState);
          const targetObj = baseObject as Record<string, unknown>;
          for (const key of Object.keys(targetObj)) {
            delete targetObj[key];
          }
          mergeDeep(targetObj, clone(newState));
        };
      }
      return (target as Record<string | symbol, unknown>)[prop];
    },
    set: (target: T, prop: string | symbol, newValue: unknown): boolean => {
      if (typeof prop === 'symbol') {
        throw new Error("Can't use symbol keys only strings");
      }
      if (Array.isArray(target) && !Number.isNaN(Number(prop))) {
        target[Number(prop)] = newValue;
        storage.add(storeKey, JSON.stringify(baseObject, stringifyMap));
        return true;
      }
      if (!Array.isArray(target) && Array.isArray(newValue)) {
        (target as Record<string, unknown>)[prop] =
          wrapWithPersistentStoreProxy(
            storeKey,
            newValue,
            storage,
            storeObject,
            baseObject,
          );
        storage.add(storeKey, JSON.stringify(baseObject, stringifyMap));
        return true;
      }
      if (!Array.isArray(target) && updatableProps.includes(prop)) {
        (target as Record<string, unknown>)[prop] = newValue;
        storage.add(storeKey, JSON.stringify(baseObject, stringifyMap));
        return true;
      }
      throw new Error(
        `Object property '${prop.toString()}' is not updatable. Can only update leaf keys: [${
          updatableProps
        }]`,
      );
    },
  });

  return proxyObj;
}

function isObject(item: unknown): item is Record<string, unknown> {
  return item !== null && typeof item === 'object' && !Array.isArray(item);
}

/**
 * Merge sources into the target keeping the structure of the target. Arrays are
 * replaced.
 * @param target the object we mutate by merging the data from source into, but
 *     keep the object structure of
 * @param source the object we merge into target
 */
function mergeDeepKeepingStructure(target: object, source: unknown) {
  if (isObject(target) && isObject(source)) {
    for (const key of Object.keys(target)) {
      if (!(key in source)) {
        continue;
      }

      const targetValue = target[key];
      const sourceValue = source[key];

      if (isObject(targetValue) && isObject(sourceValue)) {
        mergeDeepKeepingStructure(targetValue, sourceValue);
      } else if (!isObject(targetValue) && !isObject(sourceValue)) {
        target[key] = sourceValue;
      }
    }
  }
}

function mergeDeep(target: object, ...sources: object[]): object {
  if (!sources.length) {
    return target;
  }
  const source = sources.shift();

  if (isObject(target) && isObject(source)) {
    for (const key in source) {
      if (isObject(source[key])) {
        if (!target[key] || !isObject(target[key])) {
          target[key] = {};
        }
        mergeDeep(target[key] as object, source[key]);
      } else {
        target[key] = source[key];
      }
    }
  }

  return mergeDeep(target, ...sources);
}

/**
 * Stringify a Map object to an object with type and value properties.
 * @param key the key of the Map object
 * @param value the Map object
 * @return the object with type and value properties
 */
export function stringifyMap(key: string, value: unknown) {
  if (value instanceof Map) {
    const serialized: SerializedMap = {
      type: 'Map',
      value: [...value],
    };
    return serialized;
  }
  return value;
}

/**
 * Parse a Map object from an object with type and value properties.
 * @param key the key of the Map object
 * @param value the object with type and value properties
 * @return the Map object
 */
export function parseMap(key: string, value: unknown) {
  if (isObject(value)) {
    const serialized = value as unknown as SerializedMap;
    if (serialized.type === 'Map' && Array.isArray(serialized.value)) {
      return new Map(serialized.value);
    }
  }
  return value;
}

/**
 * An interface for a serialized Map object.
 */
export declare interface SerializedMap {
  type: string;
  value: Array<[unknown, unknown]>;
}

function clone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj, stringifyMap), parseMap) as T;
}

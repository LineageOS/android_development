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

import {FixedStringFormatter, FLAG_SEPARATOR, formatAsHex,} from '@trace/formatters';
import {Operation} from '@tree_node/operation';
import {PropertyTreeNode} from '@tree_node/property_tree_node';

export class TranslateFlags implements Operation<PropertyTreeNode> {
  constructor(
      private readonly flags: {[key: number]: string},
      private readonly translate: (value: string) => string = (value) => value,
  ) {}

  apply(value: PropertyTreeNode): void {
    const flagsNode = value.getChildByName('flags');
    if (flagsNode === undefined) {
      return;
    }
    const flags = flagsNode.getValue<number>() ?? 0;

    const tokens: string[] = [];
    if (flags === 0) {
      if (this.flags[0] !== undefined) {
        tokens.push(this.translate(this.flags[0]));
      }
    } else {
      Object.entries(this.flags).forEach(([key, name]) => {
        const intFlagNum = Number(key);
        if (intFlagNum !== 0 && (intFlagNum & flags) === intFlagNum) {
          tokens.push(this.translate(name));
        }
      });
    }

    if (tokens.length > 0) {
      const verboseFlagsStr = `${tokens.join(FLAG_SEPARATOR)} (${
          formatAsHex(
              flags,
              )})`;
      flagsNode.setFormatter(new FixedStringFormatter(verboseFlagsStr));
    }
  }
}

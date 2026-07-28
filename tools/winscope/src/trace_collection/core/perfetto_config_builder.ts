/*
 * Copyright (C) 2026 The Android Open Source Project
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

/** Primitive types allowed in TextProto fields. */
export type TextProtoPrimitive = string | number | boolean;

/** Acceptable field values in a TextProto node. */
export type TextProtoValue = TextProtoPrimitive | TextProtoNode;

/**
 * Checks whether a given value is a TextProtoNode instance.
 */
function isNode(value: unknown): value is TextProtoNode {
  return value instanceof TextProtoNode;
}

/**
 * Checks whether a given value is a primitive string, number, or boolean.
 */
function isPrimitive(value: unknown): value is TextProtoPrimitive {
  const type = typeof value;
  return type === 'string' || type === 'number' || type === 'boolean';
}

/**
 * Represents a node in a TextProto message structure.
 */
export class TextProtoNode {
  private readonly singularNodes = new Map<string, TextProtoNode>();
  private readonly repeatedFields = new Map<string, TextProtoValue[]>();

  /**
   * Adds a value to a repeated or primitive field in this node.
   */
  add(key: string, value: TextProtoValue): this {
    if (!isNode(value) && !isPrimitive(value)) {
      throw new Error(`Unsupported value for key '${key}': ${value}`);
    }
    let list = this.repeatedFields.get(key);
    if (!list) {
      list = [];
      this.repeatedFields.set(key, list);
    }
    if (!isNode(value) && list.includes(value)) {
      return this;
    }
    list.push(value);
    return this;
  }

  /**
   * Gets an existing singular sub-node or creates a new one by key.
   */
  getOrCreateNode(key: string): TextProtoNode {
    let existingNode = this.singularNodes.get(key);
    if (!existingNode) {
      existingNode = new TextProtoNode();
      this.singularNodes.set(key, existingNode);
    }
    return existingNode;
  }

  /**
   * Merges the properties of a JS object into this TextProtoNode.
   * Nested objects are recursively merged into existing singular sub-nodes,
   * repeated fields (arrays) have items appended, and primitive values are
   * deduplicated.
   */
  fromObject(obj: Record<string, unknown>): this {
    for (const [key, val] of Object.entries(obj)) {
      if (val === undefined || val === null) {
        continue;
      }

      if (Array.isArray(val)) {
        for (const item of val) {
          if (item === undefined || item === null) {
            continue;
          }
          if (isNode(item)) {
            this.add(key, item);
          } else if (typeof item === 'object' && !Array.isArray(item)) {
            this.add(
              key,
              new TextProtoNode().fromObject(item as Record<string, unknown>),
            );
          } else {
            this.add(key, item as TextProtoValue);
          }
        }
      } else if (isNode(val)) {
        this.getOrCreateNode(key).mergeFromNode(val);
      } else if (typeof val === 'object') {
        this.getOrCreateNode(key).fromObject(val as Record<string, unknown>);
      } else {
        this.add(key, val as TextProtoValue);
      }
    }
    return this;
  }

  /**
   * Merges fields from another TextProtoNode into this node.
   */
  mergeFromNode(other: TextProtoNode): this {
    for (const [key, singularNode] of other.singularNodes.entries()) {
      this.getOrCreateNode(key).mergeFromNode(singularNode);
    }

    for (const [key, values] of other.repeatedFields.entries()) {
      for (const val of values) {
        if (isNode(val)) {
          this.add(key, new TextProtoNode().mergeFromNode(val));
        } else {
          this.add(key, val);
        }
      }
    }
    return this;
  }

  /**
   * Returns true if this node contains any singular or repeated fields.
   */
  hasFields(): boolean {
    return this.singularNodes.size > 0 || this.repeatedFields.size > 0;
  }

  /**
   * Serializes this node into a formatted TextProto string representation.
   */
  toTextProto(indent = 0): string {
    const lines: string[] = [];
    const pad = ' '.repeat(indent);

    for (const [key, values] of this.repeatedFields.entries()) {
      for (const val of values) {
        if (isNode(val)) {
          lines.push(`${pad}${key} {`);
          lines.push(val.toTextProto(indent + 2));
          lines.push(`${pad}}`);
        } else {
          lines.push(`${pad}${key}: ${val}`);
        }
      }
    }

    for (const [key, node] of this.singularNodes.entries()) {
      if (node.hasFields()) {
        lines.push(`${pad}${key} {`);
        lines.push(node.toTextProto(indent + 2));
        lines.push(`${pad}}`);
      }
    }

    return lines.join('\n');
  }
}

/**
 * Top-level builder for managing and serializing multiple Perfetto data
 * sources.
 */
export class PerfettoConfigBuilder {
  private readonly dataSources = new Map<string, TextProtoNode>();

  /**
   * Returns an existing data source node by name, or creates a new one if it
   * doesn't exist. Calling `.fromObject(...)` on the returned node will merge
   * settings into the shared data source.
   */
  getOrCreateDataSource(name: string): TextProtoNode {
    let ds = this.dataSources.get(name);
    if (!ds) {
      ds = new TextProtoNode();
      this.dataSources.set(name, ds);
    }
    return ds;
  }

  /**
   * Returns true if any data sources have been registered in this builder.
   */
  hasDataSources(): boolean {
    return this.dataSources.size > 0;
  }

  /**
   * Serializes all registered data sources into individual TextProto configuration blocks.
   */
  buildDataSources(): string[] {
    const blocks: string[] = [];
    for (const [name, dsNode] of this.dataSources.entries()) {
      const root = new TextProtoNode();
      root
        .getOrCreateNode('data_sources')
        .getOrCreateNode('config')
        .add('name', `"${name}"`)
        .mergeFromNode(dsNode);
      blocks.push(root.toTextProto());
    }
    return blocks;
  }
}

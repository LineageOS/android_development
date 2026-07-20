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

import {
  PerfettoConfigBuilder,
  TextProtoNode,
} from './perfetto_config_builder';

describe('PerfettoConfigBuilder', () => {
  it('builds a single data source programmatically using JS objects', () => {
    const builder = new PerfettoConfigBuilder();
    builder.getOrCreateDataSource('linux.ftrace').fromObject({
      'ftrace_config': {
        'ftrace_events': ['"ftrace/print"'],
        'atrace_categories': ['"am"'],
      },
    });

    const result = builder.buildDataSources();
    expect(result.length).toBe(1);
    expect(result[0]).toContain('name: "linux.ftrace"');
    expect(result[0]).toContain('ftrace_events: "ftrace/print"');
    expect(result[0]).toContain('atrace_categories: "am"');
  });

  it('merges multiple populates for the same data source name', () => {
    const builder = new PerfettoConfigBuilder();
    builder.getOrCreateDataSource('linux.ftrace').fromObject({
      'ftrace_config': {
        'atrace_apps': ['"com.android.systemui"'],
        'atrace_categories': ['"am"'],
      },
    });

    builder.getOrCreateDataSource('linux.ftrace').fromObject({
      'ftrace_config': {
        'ftrace_events': ['"ftrace/print"'],
        'atrace_categories': ['"ss"'],
      },
    });

    const result = builder.buildDataSources();
    expect(result.length).toBe(1);
    expect(result[0]).toContain('atrace_apps: "com.android.systemui"');
    expect(result[0]).toContain('atrace_categories: "am"');
    expect(result[0]).toContain('atrace_categories: "ss"');
    expect(result[0]).toContain('ftrace_events: "ftrace/print"');
  });

  it('handles nested message structures like compact_sched', () => {
    const builder = new PerfettoConfigBuilder();
    builder.getOrCreateDataSource('linux.ftrace').fromObject({
      'ftrace_config': {
        'compact_sched': {
          'enabled': true,
        },
      },
    });

    const result = builder.buildDataSources();
    expect(result.length).toBe(1);
    expect(result[0]).toContain('compact_sched {');
    expect(result[0]).toContain('enabled: true');
  });

  it('deduplicates primitive values but allows multiple child nodes in TextProtoNode', () => {
    const node = new TextProtoNode();
    node.add('category', 'am');
    node.add('category', 'am');
    const child1 = new TextProtoNode();
    child1.add('name', 'child1');
    const child2 = new TextProtoNode();
    child2.add('name', 'child2');
    node.add('event', child1);
    node.add('event', child2);

    const proto = node.toTextProto();
    expect(proto).toContain('category: am');
    expect(proto.split('category: am').length - 1).toBe(1);
    expect(proto).toContain('name: child1');
    expect(proto).toContain('name: child2');
  });

  it('preserves repeated submessage nodes when merging TextProtoNodes', () => {
    const source = new TextProtoNode().fromObject({
      'protolog_config': {
        'group_overrides': [
          {'group_name': '"WM_DEBUG"', 'collect_stacktrace': true},
          {'group_name': '"SF_DEBUG"', 'collect_stacktrace': false},
        ],
      },
    });

    const target = new TextProtoNode();
    target.mergeFromNode(source);

    const proto = target.toTextProto();
    const groupMatches = proto.match(/group_overrides \{/g);
    expect(groupMatches?.length).toBe(2);
    expect(proto).toContain('group_name: "WM_DEBUG"');
    expect(proto).toContain('group_name: "SF_DEBUG"');
  });

  it('preserves repeated submessages in buildDataSources', () => {
    const builder = new PerfettoConfigBuilder();
    builder.getOrCreateDataSource('android.protolog').fromObject({
      'protolog_config': {
        'group_overrides': [
          {'group_name': '"WM_DEBUG"', 'collect_stacktrace': true},
          {'group_name': '"SF_DEBUG"', 'collect_stacktrace': false},
        ],
      },
    });

    const result = builder.buildDataSources();
    expect(result.length).toBe(1);
    const groupMatches = result[0].match(/group_overrides \{/g);
    expect(groupMatches?.length).toBe(2);
  });

  it('appends repeated submessage nodes even when merging single-element arrays', () => {
    const node1 = new TextProtoNode().fromObject({
      'protolog_config': {
        'group_overrides': [
          {'group_name': '"WM_DEBUG"', 'collect_stacktrace': true},
        ],
      },
    });

    const node2 = new TextProtoNode().fromObject({
      'protolog_config': {
        'group_overrides': [
          {'group_name': '"SF_DEBUG"', 'collect_stacktrace': false},
        ],
      },
    });

    const target = new TextProtoNode();
    target.mergeFromNode(node1);
    target.mergeFromNode(node2);

    const proto = target.toTextProto();
    const groupMatches = proto.match(/group_overrides \{/g);
    expect(groupMatches?.length).toBe(2);
    expect(proto).toContain('group_name: "WM_DEBUG"');
    expect(proto).toContain('group_name: "SF_DEBUG"');
  });

  it('throws an error when nested arrays or unsupported value types are passed', () => {
    const builder = new PerfettoConfigBuilder();
    expect(() => {
      builder.getOrCreateDataSource('test.datasource').fromObject({
        'nested_array': [['val1', 'val2']],
      });
    }).toThrowError(/Unsupported value for key 'nested_array'/);

    expect(() => {
      builder.getOrCreateDataSource('test.datasource').fromObject({
        'unsupported_func': (() => {}) as unknown,
      });
    }).toThrowError(/Unsupported value for key 'unsupported_func'/);
  });
});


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

import {PerfettoConfigBuilder} from './perfetto_config_builder';
import {UiTraceTarget} from './ui_trace_target';

/** Flags controlling which SurfaceFlinger elements are recorded in traces. */
export type SurfaceFlingerTraceFlag =
  | 'TRACE_FLAG_INPUT'
  | 'TRACE_FLAG_COMPOSITION'
  | 'TRACE_FLAG_EXTRA'
  | 'TRACE_FLAG_HWC'
  | 'TRACE_FLAG_BUFFERS'
  | 'TRACE_FLAG_VIRTUAL_DISPLAYS';

/** Options for configuring SurfaceFlinger tracing. */
export interface SurfaceFlingerTraceOptions {
  flags?: SurfaceFlingerTraceFlag[];
  mode?: 'MODE_ACTIVE' | 'MODE_DUMP';
}

/** Log levels for WindowManager trace collection. */
export type WmLogLevel =
  | 'LOG_LEVEL_VERBOSE'
  | 'LOG_LEVEL_DEBUG'
  | 'LOG_LEVEL_CRITICAL';

/** Log frequencies for WindowManager trace collection. */
export type WmLogFrequency =
  | 'LOG_FREQUENCY_FRAME'
  | 'LOG_FREQUENCY_TRANSACTION'
  | 'LOG_FREQUENCY_SINGLE_DUMP';

/** Options for configuring WindowManager trace collection. */
export interface WindowManagerTraceOptions {
  logLevel?: WmLogLevel;
  logFrequency?: WmLogFrequency;
}

/** Group overrides for ProtoLog trace logging. */
export interface ProtoLogGroupOverride {
  groupName: string;
  collectStacktrace?: boolean;
  logFrom?: string;
}

/** Options for configuring ProtoLog trace logging. */
export interface ProtoLogTraceOptions {
  tracingMode?: 'ENABLE_ALL' | 'DEFAULT';
  groupOverrides?: ProtoLogGroupOverride[];
}

/**
 * Adds the SurfaceFlinger layers data source configuration to the
 * PerfettoConfigBuilder.
 */
export function addSurfaceFlingerTraceConfig(
  builder: PerfettoConfigBuilder,
  options?: SurfaceFlingerTraceOptions,
): void {
  const flags = options?.flags ?? [
    'TRACE_FLAG_INPUT',
    'TRACE_FLAG_COMPOSITION',
    'TRACE_FLAG_HWC',
    'TRACE_FLAG_BUFFERS',
    'TRACE_FLAG_VIRTUAL_DISPLAYS',
  ];
  const mode = options?.mode ?? 'MODE_ACTIVE';

  builder.getOrCreateDataSource('android.surfaceflinger.layers').fromObject({
    'surfaceflinger_layers_config': {
      'mode': mode,
      'trace_flags': flags,
    },
  });
}

/**
 * Adds the WindowManager data source configuration to the
 * PerfettoConfigBuilder.
 */
export function addWindowManagerTraceConfig(
  builder: PerfettoConfigBuilder,
  options?: WindowManagerTraceOptions,
): void {
  const logLevel = options?.logLevel ?? 'LOG_LEVEL_VERBOSE';
  const logFrequency = options?.logFrequency ?? 'LOG_FREQUENCY_TRANSACTION';

  builder.getOrCreateDataSource('android.windowmanager').fromObject({
    'windowmanager_config': {
      'log_level': logLevel,
      'log_frequency': logFrequency,
    },
  });
}

/**
 * Adds the ProtoLog data source configuration to the PerfettoConfigBuilder.
 */
export function addProtoLogTraceConfig(
  builder: PerfettoConfigBuilder,
  options?: ProtoLogTraceOptions,
): void {
  const tracingMode = options?.tracingMode ?? 'ENABLE_ALL';
  const groupOverrides = options?.groupOverrides?.map((g) => ({
    'group_name': `"${g.groupName}"`,
    'collect_stacktrace': g.collectStacktrace ?? false,
    'log_from': g.logFrom ?? 'PROTOLOG_LEVEL_VERBOSE',
  }));

  builder.getOrCreateDataSource('android.protolog').fromObject({
    'protolog_config': {
      'tracing_mode': tracingMode,
      ...(groupOverrides && groupOverrides.length > 0
        ? {'group_overrides': groupOverrides}
        : {}),
    },
  });
}

/**
 * Populates a PerfettoConfigBuilder with default data source configs for a
 * given UiTraceTarget.
 */
export function populateDefaultDataSourceConfig(
  builder: PerfettoConfigBuilder,
  target: UiTraceTarget,
): void {
  switch (target) {
    case UiTraceTarget.WINDOW_MANAGER_TRACE:
      addWindowManagerTraceConfig(builder);
      break;

    case UiTraceTarget.PROTO_LOG:
      addProtoLogTraceConfig(builder);
      break;

    case UiTraceTarget.INPUT:
      builder.getOrCreateDataSource('android.input.inputevent').fromObject({
        'android_input_event_config': {
          'mode': 'TRACE_MODE_TRACE_ALL',
        },
      });
      break;

    case UiTraceTarget.SURFACE_FLINGER_TRACE:
      addSurfaceFlingerTraceConfig(builder);
      break;

    case UiTraceTarget.TRANSACTIONS:
      builder
        .getOrCreateDataSource('android.surfaceflinger.transactions')
        .fromObject({
          'surfaceflinger_transactions_config': {
            'mode': 'MODE_ACTIVE',
          },
        });
      break;

    case UiTraceTarget.TRANSITIONS:
      builder.getOrCreateDataSource('com.android.wm.shell.transition');
      break;

    case UiTraceTarget.IME:
      builder.getOrCreateDataSource('android.inputmethod');
      break;

    case UiTraceTarget.VIEW_CAPTURE:
      builder.getOrCreateDataSource('android.viewcapture');
      break;

    case UiTraceTarget.SURFACE_FLINGER_DUMP:
      addSurfaceFlingerTraceConfig(builder, {
        mode: 'MODE_DUMP',
        flags: [
          'TRACE_FLAG_INPUT',
          'TRACE_FLAG_COMPOSITION',
          'TRACE_FLAG_EXTRA',
          'TRACE_FLAG_HWC',
          'TRACE_FLAG_BUFFERS',
          'TRACE_FLAG_VIRTUAL_DISPLAYS',
        ],
      });
      break;

    case UiTraceTarget.WINDOW_MANAGER_DUMP:
      addWindowManagerTraceConfig(builder, {
        logLevel: 'LOG_LEVEL_VERBOSE',
        logFrequency: 'LOG_FREQUENCY_SINGLE_DUMP',
      });
      break;

    case UiTraceTarget.CUJ:
      builder.getOrCreateDataSource('linux.process_stats').fromObject({
        'target_buffer': 0,
        'process_stats_config': {
          'scan_all_processes_on_start': true,
        },
      });
      builder.getOrCreateDataSource('android.packages_list');
      builder.getOrCreateDataSource('linux.ftrace').fromObject({
        'ftrace_config': {
          'atrace_apps': ['"*"'],
          'atrace_categories': [
            '"ss"',
            '"am"',
            '"wm"',
            '"view"',
            '"gfx"',
            '"input"',
            '"res"',
            '"binder_driver"',
            '"dalvik"',
            '"aidl"',
            '"pm"',
            '"power"',
          ],
          'ftrace_events': [
            '"ftrace/print"',
            '"sched/sched_switch"',
            '"task/task_newtask"',
            '"task/task_rename"',
            '"sched/sched_process_exit"',
          ],
        },
      });
      builder.getOrCreateDataSource('android.surfaceflinger.frametimeline');
      break;

    default:
      break;
  }
}

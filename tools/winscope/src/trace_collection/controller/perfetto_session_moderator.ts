/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {assertDefined} from '@common/assert';
import {getLogger, Logger} from '@compat/logging';
import {UserNotifier} from '@services/user_notifier';
import {AdbDeviceConnection} from '@trace_collection/adb_device_connection';
import {TracingSession} from '@trace_collection/controller/tracing_session';
import {PerfettoConfigBuilder} from '@trace_collection/core/perfetto_config_builder';
import {AdbFileIdentifier, TraceTarget} from '@trace_collection/trace_target';
import {makeWarningProxyTracingWarnings} from '@trace_collection/warnings';

/** Filepaths for Perfetto configs and traces. */
export const PERFETTO_TRACE_FILE =
  '/data/misc/perfetto-traces/winscope-proxy-trace.perfetto-trace';
/** Filepath for Perfetto dump. */
export const PERFETTO_DUMP_FILE =
  '/data/misc/perfetto-traces/winscope-proxy-dump.perfetto-trace';
/** Filepath for Perfetto trace config. */
export const PERFETTO_TRACE_CONFIG_FILE =
  '/data/misc/perfetto-configs/winscope-proxy-trace.conf';
/** Filepath for Perfetto dump config. */
export const PERFETTO_DUMP_CONFIG_FILE =
  '/data/misc/perfetto-configs/winscope-proxy-dump.conf';
/** Unique session name for Perfetto trace. */
export const PERFETTO_UNIQUE_SESSION_NAME = 'winscope proxy perfetto tracing';

/**
 * The header for the Perfetto tracing sessions table.
 */
export const PERFETTO_TRACING_SESSIONS_START = `TRACING SESSIONS:

ID      UID     STATE      BUF (#) KB   DUR (s)   #DS  STARTED  NAME
===     ===     =====      ==========   =======   ===  =======  ====\n`;
/**
 * The footer for the Perfetto tracing sessions table.
 */
export const PERFETTO_TRACING_SESSIONS_END =
  '\nNOTE: Some tracing sessions are not reported in the list above.';

/**
 * The moderator for Perfetto sessions.
 */
export class PerfettoSessionModerator {
  private queryResult: string | undefined;
  private prevSessionActive = false;
  private concurrentSessions: number | undefined;
  private readonly configFilepath: string;

  constructor(
    private readonly device: AdbDeviceConnection,
    private readonly isDump: boolean,
    private readonly logger: Logger = getLogger('PerfettoSessionModerator'),
  ) {
    this.configFilepath = isDump
      ? PERFETTO_DUMP_CONFIG_FILE
      : PERFETTO_TRACE_CONFIG_FILE;
  }

  async clearPreviousConfigFiles() {
    this.logger.debug(
      'Clearing perfetto config file for previous tracing session',
    );
    const output = await this.device.runShellCommand(
      `rm -f ${this.configFilepath}`,
    );
    this.logger.debug(
      `Cleared perfetto config file for previous tracing session. Output: ${
        output
      }`,
    );
  }

  async isTooManySessions() {
    if (this.concurrentSessions === undefined) {
      this.concurrentSessions = await this.getConcurrentSessions();
    }
    const tooManyPerfettoSessions = this.concurrentSessions >= 5;
    if (tooManyPerfettoSessions) {
      const warning =
        'Limit of 5 Perfetto sessions reached on device. Will attempt to collect legacy traces.';
      UserNotifier.add(makeWarningProxyTracingWarnings([warning])).notify();
    }
    return tooManyPerfettoSessions;
  }

  async tryStopCurrentPerfettoSession() {
    if (this.concurrentSessions === undefined) {
      this.concurrentSessions = await this.getConcurrentSessions();
    }
    if (!this.prevSessionActive) {
      return;
    }
    this.logger.debug('Stopping already-running winscope perfetto session.');
    const output = await this.device?.runShellCommand(
      'perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop',
    );
    this.prevSessionActive = false;
    this.logger.debug(
      `Stopped already-running winscope perfetto session. Output: ${output}`,
    );
  }

  async isDataSourceAvailable(ds: string): Promise<boolean> {
    const queryResult = await this.getQueryResult();
    return queryResult.includes(ds);
  }

  createTracingSession(
    configBuilder: PerfettoConfigBuilder = new PerfettoConfigBuilder(),
    setupCmds: string[] = [],
    teardownCmds: string[] = [],
  ): TracingSession {
    if (this.isDump) {
      return new TracingSession(this.makePerfettoDumpTarget(configBuilder));
    } else {
      return new TracingSession(
        this.makePerfettoTraceTarget(configBuilder, setupCmds, teardownCmds),
      );
    }
  }

  private makePerfettoDumpTarget(configBuilder: PerfettoConfigBuilder) {
    const dataSourceBlocks = configBuilder.buildDataSources();
    return new TraceTarget(
      'PerfettoDump',
      [],
      `cat << EOF > ${PERFETTO_DUMP_CONFIG_FILE}
${dataSourceBlocks.join('\n')}
buffers {
  size_kb: 500000
  fill_policy: RING_BUFFER
}
duration_ms: 1
EOF
rm -f ${PERFETTO_DUMP_FILE}
perfetto --out ${PERFETTO_DUMP_FILE} --txt --config ${PERFETTO_DUMP_CONFIG_FILE}
echo 'Dumped perfetto'`,
      '',
      [new AdbFileIdentifier(PERFETTO_DUMP_FILE, [], 'dump.perfetto-trace')],
    );
  }

  private makePerfettoTraceTarget(
    configBuilder: PerfettoConfigBuilder,
    setupCmds: string[] = [],
    teardownCmds: string[] = [],
  ) {
    const stopCmdStr = [
      'perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop',
      "echo 'Perfetto trace stopped.'",
      ...teardownCmds,
    ].join('\n');

    configBuilder.getOrCreateDataSource('linux.process_stats').fromObject({
      'target_buffer': 0,
      'process_stats_config': {
        'scan_all_processes_on_start': true,
      },
    });

    configBuilder.getOrCreateDataSource('linux.ftrace').fromObject({
      'ftrace_config': {
        'ftrace_events': [
          '"ftrace/print"',
          '"task/task_newtask"',
          '"task/task_rename"',
        ],
        'atrace_categories': ['"ss"', '"wm"'],
      },
    });

    const dataSourceBlocks = configBuilder.buildDataSources();
    return new TraceTarget(
      'PerfettoTrace',
      setupCmds,
      `cat << EOF > ${PERFETTO_TRACE_CONFIG_FILE}
${dataSourceBlocks.join('\n')}
buffers {
  size_kb: 500000
  fill_policy: RING_BUFFER
}
duration_ms: 0
file_write_period_ms: 999999999
write_into_file: true
unique_session_name: "${PERFETTO_UNIQUE_SESSION_NAME}"
EOF
rm -f ${PERFETTO_TRACE_FILE}
perfetto --out ${PERFETTO_TRACE_FILE} --txt --config ${
        PERFETTO_TRACE_CONFIG_FILE
      } --detach=WINSCOPE-PROXY-TRACING-SESSION
echo 'Perfetto trace started.'`,
      stopCmdStr,
      [new AdbFileIdentifier(PERFETTO_TRACE_FILE, [], 'trace.perfetto-trace')],
    );
  }

  private async getConcurrentSessions(): Promise<number> {
    const queryRes = await this.getQueryResult();
    const startIndex = queryRes.indexOf(PERFETTO_TRACING_SESSIONS_START);
    let numberOfConcurrentSessions = 0;
    if (startIndex !== -1) {
      let concurrentSessions = queryRes.slice(startIndex);
      this.logger.debug(`Concurrent sessions:\n${concurrentSessions}`);
      concurrentSessions = concurrentSessions.slice(
        PERFETTO_TRACING_SESSIONS_START.length,
      );

      const endIndex = concurrentSessions.indexOf(
        PERFETTO_TRACING_SESSIONS_END,
      );
      if (endIndex !== -1) {
        concurrentSessions = concurrentSessions.slice(0, endIndex);
      }

      const trimmedSessions = concurrentSessions.trim();
      numberOfConcurrentSessions =
        trimmedSessions.length > 0 ? trimmedSessions.split('\n').length : 0;

      if (concurrentSessions.includes(PERFETTO_UNIQUE_SESSION_NAME)) {
        this.prevSessionActive = true;
        numberOfConcurrentSessions -= 1;
      }
    }
    return numberOfConcurrentSessions;
  }

  private async getQueryResult(): Promise<string> {
    if (this.queryResult === undefined) {
      this.queryResult = await this.device.runShellCommand('perfetto --query');
    }
    return this.queryResult;
  }
}

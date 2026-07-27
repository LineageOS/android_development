/*
 * Copyright (C) 2025 The Android Open Source Project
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

import {UserNotifierChecker} from '@services/testing/user_notifier_checker';
import {AdbDeviceState} from '@trace_collection/adb_device_connection';
import {ConnectionStateListener} from '@trace_collection/connection_state_listener';
import {PerfettoConfigBuilder} from '@trace_collection/core/perfetto_config_builder';
import {MockAdbDeviceConnection} from '@trace_collection/mock/mock_adb_device_connection';
import {AdbFileIdentifier, TraceTarget} from '@trace_collection/trace_target';
import {makeWarningProxyTracingWarnings} from '@trace_collection/warnings';
import {
  PERFETTO_DUMP_CONFIG_FILE,
  PERFETTO_DUMP_FILE,
  PERFETTO_TRACE_CONFIG_FILE,
  PERFETTO_TRACE_FILE,
  PERFETTO_TRACING_SESSIONS_END,
  PERFETTO_TRACING_SESSIONS_START,
  PERFETTO_UNIQUE_SESSION_NAME,
  PerfettoSessionModerator,
} from './perfetto_session_moderator';
import {TracingSession} from './tracing_session';

describe('PerfettoSessionModerator', () => {
  const mockDevice = new MockAdbDeviceConnection(
    '35562',
    'Pixel 6',
    AdbDeviceState.AVAILABLE,
    jasmine.createSpyObj<ConnectionStateListener>('', ['onDevicesChange']),
  );
  let runShellCmdSpy: jasmine.Spy;

  beforeEach(() => {
    runShellCmdSpy = spyOn(mockDevice, 'runShellCommand');
  });

  describe('clearPreviousConfigFiles', () => {
    it('trace', async () => {
      const moderator = new PerfettoSessionModerator(mockDevice, false);
      await moderator.clearPreviousConfigFiles();
      expect(runShellCmdSpy).toHaveBeenCalledOnceWith(
        `rm -f ${PERFETTO_TRACE_CONFIG_FILE}`,
      );
    });

    it('dump', async () => {
      const moderator = new PerfettoSessionModerator(mockDevice, true);
      await moderator.clearPreviousConfigFiles();
      expect(runShellCmdSpy).toHaveBeenCalledOnceWith(
        `rm -f ${PERFETTO_DUMP_CONFIG_FILE}`,
      );
    });
  });

  describe('isTooManySessions', () => {
    let moderator: PerfettoSessionModerator;
    let userNotifierChecker: UserNotifierChecker;

    beforeEach(() => {
      moderator = new PerfettoSessionModerator(mockDevice, false);
      userNotifierChecker = new UserNotifierChecker();
    });

    it('handles within limit', async () => {
      setQueryResp(PERFETTO_TRACING_SESSIONS_START + 'session1');
      await checkNotTooManySessions();
    });

    it('handles within limit (end query message present)', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          'session1' +
          PERFETTO_TRACING_SESSIONS_END,
      );
      expect(await moderator.isTooManySessions()).toBeFalse();
    });

    it('handles within limit with existing session', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          `session1\nsession2\n${
            PERFETTO_UNIQUE_SESSION_NAME
          }\nsession4\nsession5`,
      );
      await checkNotTooManySessions();
    });

    it('handles within limit with existing session (end query message present)', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          `session1\nsession2\n${
            PERFETTO_UNIQUE_SESSION_NAME
          }\nsession4\nsession5` +
          PERFETTO_TRACING_SESSIONS_END,
      );
      await checkNotTooManySessions();
    });

    it('warns if above limit', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          'session1\nsession2\nsession3\nsession4\nsession5',
      );
      await checkTooManySessions();
    });

    it('warns if above limit (end query message present)', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          'session1\nsession2\nsession3\nsession4\nsession5' +
          PERFETTO_TRACING_SESSIONS_END,
      );
      await checkTooManySessions();
    });
    it('warns if above limit with existing session', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          `session1\nsession2\nsession3\n${
            PERFETTO_UNIQUE_SESSION_NAME
          }\nsession4\nsession5`,
      );
      await checkTooManySessions();
    });
    it('warns if above limit with existion session (end query message present)', async () => {
      setQueryResp(
        PERFETTO_TRACING_SESSIONS_START +
          `session1\nsession2\nsession3\n${
            PERFETTO_UNIQUE_SESSION_NAME
          }\nsession4\nsession5` +
          PERFETTO_TRACING_SESSIONS_END,
      );
      await checkTooManySessions();
    });

    it('handles real device output with 0 active sessions', async () => {
      const realOutput = `
Not meant for machine consumption. Use --query-raw for scripts.

Service: Perfetto v48.0
Tracing sessions: 0 (started: 0)

PRODUCER PROCESSES CONNECTED:

ID     PID      UID      FLAGS  NAME                                       SDK
==     ===      ===      =====  ====                                       ===
1      123      1000            /system/bin/surfaceflinger
2      456      1000            /system/bin/system_server

DATA SOURCES REGISTERED:

NAME                                     PRODUCER                     DETAILS
===                                      ========                     ========
android.surfaceflinger.layers            /system/bin/surfaceflinger (1)
android.windowmanager                    /system/bin/system_server (2)

TRACING SESSIONS:

ID      UID     STATE      BUF (#) KB   DUR (s)   #DS  STARTED  NAME
===     ===     =====      ==========   =======   ===  =======  ====
`;
      setQueryResp(realOutput);
      await checkNotTooManySessions();
    });

    function setQueryResp(resp: string) {
      runShellCmdSpy.withArgs('perfetto --query').and.returnValue(resp);
    }

    async function checkNotTooManySessions() {
      expect(await moderator.isTooManySessions()).toBeFalse();
      userNotifierChecker.expectNone();
    }

    async function checkTooManySessions() {
      expect(await moderator.isTooManySessions()).toBeTrue();
      userNotifierChecker.expectNotified([
        makeWarningProxyTracingWarnings([
          'Limit of 5 Perfetto sessions reached on device. Will attempt to collect legacy traces.',
        ]),
      ]);
    }
  });

  describe('tryStopCurrentPerfettoSession', () => {
    let moderator: PerfettoSessionModerator;

    beforeEach(() => {
      moderator = new PerfettoSessionModerator(mockDevice, false);
    });

    it('handles no existing session', async () => {
      runShellCmdSpy.and.returnValue('');
      await moderator.tryStopCurrentPerfettoSession();
      expect(runShellCmdSpy.calls.allArgs().flat()).toEqual([
        'perfetto --query',
      ]);
    });

    it('stops existing session only once', async () => {
      runShellCmdSpy.and.returnValue('');
      runShellCmdSpy
        .withArgs('perfetto --query')
        .and.returnValue(
          PERFETTO_TRACING_SESSIONS_START + PERFETTO_UNIQUE_SESSION_NAME,
        );
      await moderator.tryStopCurrentPerfettoSession();
      await moderator.tryStopCurrentPerfettoSession();
      expect(runShellCmdSpy.calls.allArgs().flat()).toEqual([
        'perfetto --query',
        'perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop',
      ]);
    });

    it('stops existing session (end query message present)', async () => {
      runShellCmdSpy.and.returnValue('');
      runShellCmdSpy
        .withArgs('perfetto --query')
        .and.returnValue(
          PERFETTO_TRACING_SESSIONS_START +
            PERFETTO_UNIQUE_SESSION_NAME +
            PERFETTO_TRACING_SESSIONS_END,
        );
      await moderator.tryStopCurrentPerfettoSession();
      expect(runShellCmdSpy.calls.allArgs().flat()).toEqual([
        'perfetto --query',
        'perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop',
      ]);
    });
  });

  describe('isDataSourceAvailable', () => {
    let moderator: PerfettoSessionModerator;

    beforeEach(() => {
      moderator = new PerfettoSessionModerator(mockDevice, false);
    });

    it('true if available', async () => {
      runShellCmdSpy.withArgs('perfetto --query').and.returnValue('ds1');
      expect(await moderator.isDataSourceAvailable('ds1')).toEqual(true);
    });

    it('false if not available', async () => {
      runShellCmdSpy.withArgs('perfetto --query').and.returnValue('');
      expect(await moderator.isDataSourceAvailable('ds1')).toEqual(false);
    });
  });

  describe('createTracingSession', () => {
    it('trace', () => {
      const moderator = new PerfettoSessionModerator(mockDevice, false);
      const session = moderator.createTracingSession(makeMockConfigBuilder());
      const expectedTarget = new TraceTarget(
        'PerfettoTrace',
        [],
        `cat << EOF > ${PERFETTO_TRACE_CONFIG_FILE}
data_sources {
  config {
    name: "ds1"
    extra_config_1 {
      config_param_1: false
    }
  }
}
data_sources {
  config {
    name: "ds2"
    extra_config_2 {
      config_param_2: 1
    }
  }
}
data_sources {
  config {
    name: "linux.process_stats"
    target_buffer: 0
    process_stats_config {
      scan_all_processes_on_start: true
    }
  }
}
data_sources {
  config {
    name: "linux.ftrace"
    ftrace_config {
      ftrace_events: "ftrace/print"
      ftrace_events: "task/task_newtask"
      ftrace_events: "task/task_rename"
      atrace_categories: "ss"
      atrace_categories: "wm"
    }
  }
}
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
        `perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop
echo 'Perfetto trace stopped.'`,
        [
          new AdbFileIdentifier(
            PERFETTO_TRACE_FILE,
            [],
            'trace.perfetto-trace',
          ),
        ],
      );
      expect(session).toEqual(new TracingSession(expectedTarget));
    });

    it('trace with setup and teardown commands', () => {
      const moderator = new PerfettoSessionModerator(mockDevice, false);
      const session = moderator.createTracingSession(
        makeMockConfigBuilder(),
        ['setup_cmd_1', 'setup_cmd_2'],
        ['teardown_cmd_1', 'teardown_cmd_2'],
      );
      const expectedTarget = new TraceTarget(
        'PerfettoTrace',
        ['setup_cmd_1', 'setup_cmd_2'],
        `cat << EOF > ${PERFETTO_TRACE_CONFIG_FILE}
data_sources {
  config {
    name: "ds1"
    extra_config_1 {
      config_param_1: false
    }
  }
}
data_sources {
  config {
    name: "ds2"
    extra_config_2 {
      config_param_2: 1
    }
  }
}
data_sources {
  config {
    name: "linux.process_stats"
    target_buffer: 0
    process_stats_config {
      scan_all_processes_on_start: true
    }
  }
}
data_sources {
  config {
    name: "linux.ftrace"
    ftrace_config {
      ftrace_events: "ftrace/print"
      ftrace_events: "task/task_newtask"
      ftrace_events: "task/task_rename"
      atrace_categories: "ss"
      atrace_categories: "wm"
    }
  }
}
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
        `perfetto --attach=WINSCOPE-PROXY-TRACING-SESSION --stop
echo 'Perfetto trace stopped.'
teardown_cmd_1
teardown_cmd_2`,
        [
          new AdbFileIdentifier(
            PERFETTO_TRACE_FILE,
            [],
            'trace.perfetto-trace',
          ),
        ],
      );
      expect(session).toEqual(new TracingSession(expectedTarget));
    });

    it('dump', () => {
      const moderator = new PerfettoSessionModerator(mockDevice, true);
      const session = moderator.createTracingSession(makeMockConfigBuilder());
      const expectedTarget = new TraceTarget(
        'PerfettoDump',
        [],
        `cat << EOF > ${PERFETTO_DUMP_CONFIG_FILE}
data_sources {
  config {
    name: "ds1"
    extra_config_1 {
      config_param_1: false
    }
  }
}
data_sources {
  config {
    name: "ds2"
    extra_config_2 {
      config_param_2: 1
    }
  }
}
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
      expect(session).toEqual(new TracingSession(expectedTarget));
    });

    function makeMockConfigBuilder(): PerfettoConfigBuilder {
      const b = new PerfettoConfigBuilder();
      b.getOrCreateDataSource('ds1').fromObject({
        'extra_config_1': {
          'config_param_1': false,
        },
      });
      b.getOrCreateDataSource('ds2').fromObject({
        'extra_config_2': {
          'config_param_2': 1,
        },
      });
      return b;
    }
  });
});

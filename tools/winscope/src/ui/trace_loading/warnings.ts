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

import {TimeRange} from '@common/time/time';
import {TimeDuration} from '@common/time/time_duration';
import {UserWarning} from '@messaging/user_warning';
import {TRACE_INFO} from '@trace_api/trace_info';
import {TraceType} from '@trace_api/trace_type';

import {BugreportData, BuildType} from './bugreport_data';
import {ParsingErrorType} from './parsing_error_type';

/**
 * A warning for when not all transitions in a trace can be parsed.
 * @return The warning for when not all transitions in a trace can be parsed.
 */
export function makeWarningCannotParseAllTransitions(): UserWarning {
  return new UserWarning(
    'cannot parse all transitions',
    'Cannot parse all transitions. Some may be missing in Transitions viewer.',
  );
}

/**
 * A warning for when a trace entry cannot be visualized.
 * @param errorMessage The error message describing why it cannot be visualized.
 * @return The warning for when a trace entry cannot be visualized.
 */
export function makeWarningCannotVisualizeTraceEntry(
  errorMessage: string,
): UserWarning {
  return new UserWarning('cannot visualize trace entry', errorMessage);
}

/**
 * A warning for a corrupted archive.
 * @param file The corrupted archive file.
 * @return The warning for a corrupted archive.
 */
export function makeWarningCorruptedArchive(file: File): UserWarning {
  return new UserWarning(
    'corrupted archive',
    `${file.name}: corrupted archive`,
  );
}

/**
 * A warning for when timeline data fails to initialize.
 * @return The warning for when timeline data fails to initialize.
 */
export function makeWarningFailedToInitializeTimelineData(): UserWarning {
  return new UserWarning(
    'failed to initialize timeline data',
    'Cannot visualize all traces: Failed to initialize timeline data.\nTry removing some traces.',
  );
}

/**
 * A warning for an incomplete frame mapping.
 * @param errorMessage The error message from the incomplete frame mapping.
 * @return The warning for an incomplete frame mapping.
 */
export function makeWarningIncompleteFrameMapping(
  errorMessage: string,
): UserWarning {
  return new UserWarning(
    'incomplete frame mapping',
    `Error occurred in frame mapping: ${errorMessage}`,
  );
}

/**
 * A warning to notify the user that trace processor errors are present in the
 * stats table.
 * @param traceTypesWithParsingErrors Map containing trace types and their parsing errors.
 * @return The warning for trace processor errors.
 */
export function makeWarningTraceProcessorError(
  traceTypesWithParsingErrors: Map<TraceType, ParsingErrorType[]>,
): UserWarning {
  const traceTypeNames = Array.from(traceTypesWithParsingErrors)
    .map(([traceType, _]) => TRACE_INFO[traceType].name)
    .join(', ');
  return new UserWarning(
    'trace processor error',
    `Trace processor errors were identified on the following traces: ${
      traceTypeNames
    }`,
  );
}

/**
 * A warning for a missing persistent trace.
 * @param bugreportData The bugreport metadata.
 * @param persistentTracingProperty The name of the persistent tracing property.
 * @return The warning for a missing persistent trace.
 */
export function makeWarningMissingPersistentTrace(
  bugreportData: BugreportData,
  persistentTracingProperty: string,
): UserWarning {
  return new UserWarning(
    'missing persistent trace',
    makeMissingPersistentTraceErrorMessage(
      bugreportData,
      persistentTracingProperty,
    ),
  );
}

/**
 * A warning for when no trace targets are selected.
 * @return The warning for when no trace targets are selected.
 */
export function makeWarningNoTraceTargetsSelected(): UserWarning {
  return new UserWarning(
    'No trace targets selected.',
    'No trace targets selected.',
  );
}

/**
 * Helper to generate the error message for missing persistent trace warning.
 * @param bugreportData The bugreport metadata.
 * @param persistentTracingProperty The name of the persistent tracing property.
 * @return The error message string.
 */
function makeMissingPersistentTraceErrorMessage(
  bugreportData: BugreportData,
  persistentTracingProperty: string,
): string {
  const baseMessage = 'No Winscope Perfetto trace found in bug report.';

  if (bugreportData.buildType === BuildType.USER) {
    return `${
      baseMessage
    } This is expected on 'user' builds. Persistent tracing usually requires a 'userdebug' or 'eng' build, or root access.`;
  }

  if (!bugreportData.isPersistentTracingEnabled) {
    return `${baseMessage} The persistent tracing property ('${
      persistentTracingProperty
    }') seems to be disabled. You can try enabling it via:\n'adb shell setprop ${
      persistentTracingProperty
    } 1 && adb reboot'\nThen, reproduce the issue and capture a new bug report.`;
  }

  // Unknown issue
  return `${
    baseMessage
  } Ensure the bugreport comes from a device where persistent tracing is enabled (e.g., test devices or using 'adb shell setprop ${
    persistentTracingProperty
  } 1').`;
}

/**
 * A warning for a proxy trace timeout.
 * @return The warning for a proxy trace timeout.
 */
export function makeWarningProxyTraceTimeout(): UserWarning {
  return new UserWarning(
    'proxy trace timeout',
    'Errors occurred during tracing: trace timed out',
  );
}

/**
 * A warning for when no valid files are found.
 * @param traces The list of trace filenames/descriptors, if any.
 * @return The warning for when no valid files are found.
 */
export function makeWarningNoValidFiles(traces?: string[]): UserWarning {
  const message =
    'No valid trace files found' + (traces ? ` for ${traces.join(', ')}` : '');
  return new UserWarning('no valid files', message);
}

/**
 * A warning for a trace with elapsed timestamps.
 * @param descriptor The descriptor of the trace.
 * @return The warning for a trace with elapsed timestamps.
 */
export function makeWarningTraceHasElapsedTimestamps(
  descriptor: string,
): UserWarning {
  return new UserWarning(
    'elapsed trace',
    `${descriptor}: trace contains only elapsed timestamps` +
      ' so many not be accurately synced with other real-time traces.',
  );
}

/**
 * A warning for a trace with old data.
 * @param descriptors The list of trace descriptors.
 * @param timeGap The time range representing the gap, if any.
 * @return The warning for a trace with old data.
 */
export function makeWarningTraceHasOldData(
  descriptors: string[],
  timeGap?: TimeRange,
): UserWarning {
  const elapsedTime = timeGap
    ? new TimeDuration(timeGap.endNs - timeGap.startNs)
    : undefined;
  const message =
    `${descriptors.join(', ')}: discarded because data is old` +
    (timeGap ? `er than ${elapsedTime?.format()}` : '');
  return new UserWarning('old trace', message);
}

/**
 * A warning for a trace that has been overridden.
 * @param descriptor The descriptor of the overridden trace.
 * @param overridingType The type of trace overriding it, if any.
 * @return The warning for a trace that has been overridden.
 */
export function makeWarningTraceOverridden(
  descriptor: string,
  overridingType?: TraceType,
): UserWarning {
  return new UserWarning(
    'trace overridden',
    makeWarningTraceErrorMessage(descriptor, overridingType),
  );
}

/**
 * Helper to generate the error message for overridden trace warning.
 * @param descriptor The descriptor of the overridden trace.
 * @param overridingType The type of trace overriding it, if any.
 * @return The error message string.
 */
function makeWarningTraceErrorMessage(
  descriptor: string,
  overridingType?: TraceType,
): string {
  if (overridingType !== undefined) {
    return `${descriptor}: overridden by another trace of type ${
      TraceType[overridingType]
    }`;
  }
  return `${descriptor}: overridden by another trace of same type`;
}

/**
 * A warning for an unsupported file format.
 * @param descriptor The descriptor of the unsupported file.
 * @return The warning for an unsupported file format.
 */
export function makeWarningUnsupportedFileFormat(
  descriptor: string,
): UserWarning {
  return new UserWarning(
    'unsupported format',
    `${descriptor}: unsupported format`,
  );
}

/**
 * A warning for when CSV export fails.
 * @param errorMessage The error message describing why export failed.
 * @return The warning for when CSV export fails.
 */
export function makeWarningFailedToExportToCsv(
  errorMessage: string,
): UserWarning {
  return new UserWarning('failed to export to CSV', errorMessage);
}

/**
 * A warning for when there are no results to export to CSV.
 * @return The warning for when there are no results to export to CSV.
 */
export function makeWarningNoResultsToExport(): UserWarning {
  return new UserWarning('No results to export', 'No results to export');
}

/**
 * A warning for when the result set is too large to export to CSV.
 * @param maxRows The maximum allowed rows for export.
 * @return The warning for when the result set is too large to export.
 */
export function makeWarningExportTooLarge(maxRows: number): UserWarning {
  return new UserWarning(
    'Export too large',
    `Result set is too large for CSV export (max ${
      maxRows
    } rows). Try narrowing your query.`,
  );
}

/**
 * A warning for when an external TraceProcessor is connected, such that only
 * MP4 files can be loaded through the Winscope UI.
 * @return The warning for when only MP4 files can be loaded locally.
 */
export function makeWarningExternalTraceProcessorMp4Only(): UserWarning {
  return new UserWarning(
    'external trace processor mp4 only',
    'When connected to an external Trace Processor, you can only load screen recordings (.mp4) locally.',
  );
}

/**
 * A warning for when we fail to connect to the external Trace Processor.
 * @param errorMessage The error message describing the connection failure.
 * @return The warning for when we fail to connect to the external processor.
 */
export function makeWarningFailedToConnectToExternalProcessor(
  errorMessage: string,
): UserWarning {
  return new UserWarning(
    'failed to connect to external processor',
    `Failed to connect to external trace processor: ${errorMessage}`,
  );
}

/**
 * A warning for when we fail to load viewers.
 * @param errorMessage The error message from the failed viewer loading.
 * @return The warning for when we fail to load viewers.
 */
export function makeWarningFailedToLoadViewers(
  errorMessage: string,
): UserWarning {
  return new UserWarning(
    'failed to load viewers',
    `Failed to load viewers: ${errorMessage}`,
  );
}

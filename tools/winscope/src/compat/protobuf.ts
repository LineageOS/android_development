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

import {descriptors as perfettoTraceDescriptorsBin} from '@protos/perfetto/trace/descriptors';
import {EditorInfoProto as EditorInfoProtoUdc} from '@protos/ime/udc/editorinfo_pb';
import {InputConnectionCallProto as InputConnectionCallProtoUdc} from '@protos/ime/udc/inputconnection_pb';
import {InputMethodServiceTraceFileProto as InputMethodServiceTraceFileProtoUdc, InputMethodServiceTraceProto as InputMethodServiceTraceProtoUdc,} from '@protos/ime/udc/inputmethodeditortrace_pb';
import {InputMethodClientsTraceFileProto as InputMethodClientsTraceFileProtoUdc, InputMethodClientsTraceProto as InputMethodClientsTraceProtoUdc,} from '@protos/ime/udc/inputmethodeditortrace_pb';
import {InputMethodManagerServiceTraceFileProto as InputMethodManagerServiceTraceFileProtoUdc, InputMethodManagerServiceTraceProto as InputMethodManagerServiceTraceProtoUdc,} from '@protos/ime/udc/inputmethodeditortrace_pb';
import {InputMethodServiceProto as InputMethodServiceProtoUdc} from '@protos/ime/udc/inputmethodservice_pb';
import {SoftInputWindowProto as SoftInputWindowProtoUdc} from '@protos/ime/udc/softinputwindow_pb';
import {QueryArgs as PerfettoQueryArgs, RegisterSqlPackageArgs as PerfettoRegisterSqlPackageArgs, ResetTraceProcessorArgs as PerfettoResetTraceProcessorArgs, TraceProcessorRpc as PerfettoTraceProcessorRpc, TraceProcessorRpcStream as PerfettoTraceProcessorRpcStream,} from '@protos/perfetto/trace_processor/trace_processor_pb';
import {InputMethodServiceTraceProto as PerfettoInputMethodServiceTraceProto} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/inputmethodeditor_pb';
import {InputMethodClientsTraceProto as PerfettoInputMethodClientsTraceProto} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/inputmethodeditor_pb';
import {InputMethodManagerServiceTraceProto as PerfettoInputMethodManagerServiceTraceProto} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/inputmethodeditor_pb';
import {ProtoLogLevel as PerfettoProtoLogLevel} from '@protos/third_party/android/frameworks/native/tracing/winscope/protolog_pb';
import {ProtoLogViewerConfig as PerfettoProtoLogViewerConfig} from '@protos/third_party/android/frameworks/native/tracing/winscope/protolog_pb';
import {ProtoLogMessage as PerfettoProtoLogMessage} from '@protos/third_party/android/frameworks/native/tracing/winscope/protolog_pb';
import {WindowManagerServiceDumpProto as PerfettoWindowManagerServiceDumpProto} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/server/windowmanagerservice_pb';
import {ShellHandlerMapping as PerfettoShellHandlerMapping, ShellHandlerMappings as PerfettoShellHandlerMappings, ShellTransition as PerfettoShellTransition,} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/shell_transition_pb';
import {LayersSnapshotProto as PerfettoLayersSnapshotProto} from '@protos/third_party/android/frameworks/native/tracing/winscope/surfaceflinger_layers_pb';
import {HwcCompositionType as PerfettoHwcCompositionType} from '@protos/third_party/android/frameworks/native/tracing/winscope/surfaceflinger_layers_pb';
import {TransactionTraceEntry as PerfettoTransactionTraceEntry, TransactionTraceFile as PerfettoTransactionTraceFile,} from '@protos/third_party/android/frameworks/native/tracing/winscope/surfaceflinger_transactions_pb';
import {LayerState as PerfettoLayerState} from '@protos/third_party/android/frameworks/native/tracing/winscope/surfaceflinger_transactions_pb';
import {FrameworksNativeInternedData} from '@protos/third_party/android/frameworks/native/tracing/frameworks_native_interned_data_pb';
import {typedef as PerfettoTypedefExtension} from '@protos/third_party/android/frameworks/native/tracing/winscope/common/typedef_pb';
import {ViewCapture as PerfettoViewCapture} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/viewcapture_pb';
import {WindowManagerTraceEntry as PerfettoWindowManagerTraceEntry} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/windowmanager_pb';
import {WinscopeExtensions} from '@protos/third_party/android/frameworks/native/tracing/winscope/frameworks_native_winscope_pb';
import {FrameworksNativeWinscopeTracePacket} from '@protos/third_party/android/frameworks/native/tracing/winscope/frameworks_native_winscope_pb';
import {FrameworksBaseWinscopeTracePacket} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/frameworks_base_winscope_pb';
import {FrameworksBaseWinscopeExtensions} from '@protos/third_party/android/frameworks/base/proto/tracing/winscope/frameworks_base_winscope_pb';
import {FrameworksNativeWinscopeExtensions} from '@protos/third_party/android/frameworks/native/tracing/winscope/frameworks_native_winscope_pb';
import {ClockSnapshot as PerfettoClockSnapshot} from '@protos/perfetto/trace/clock_snapshot_pb';
import {InternedData as PerfettoInternedData} from '@protos/perfetto/trace/interned_data/interned_data_pb';
import {InternedString as PerfettoInternedString} from '@protos/perfetto/trace/profiling/profile_common_pb';
import {FrameworksBaseInternedData} from '@protos/third_party/android/frameworks/base/proto/tracing/frameworks_base_interned_data_pb';
import {TracePacket as PerfettoTracePacket} from '@protos/perfetto/trace/trace_packet_pb';
import {Trace as PerfettoTrace} from '@protos/perfetto/trace/trace_pb';

import {ProtoLogFileProto as ProtoLogFileProtoUdc, ProtoLogMessage as ProtoLogMessageUdc,} from '@protos/protolog/udc/protolog_pb';
import {LayersTraceFileProto as LayersTraceFileProtoUdc, LayersTraceProto as LayersTraceProtoUdc,} from '@protos/surfaceflinger/udc/layerstrace_pb';
import {Target as TargetUdc, TransitionTraceProto as TransitionTraceProtoUdc, Transition as TransitionUdc,} from '@protos/transitions/udc/windowmanagertransitiontrace_pb';
import {HandlerMapping as ShellHandlerMappingUdc, Transition as ShellTransitionProtoUdc, WmShellTransitionTraceProto as WmShellTransitionTraceProtoUdc,} from '@protos/transitions/udc/wm_shell_transition_trace_pb';
import {ExportedData as ExportedDataUdc, WindowData as WindowDataUdc,} from '@protos/viewcapture/udc/view_capture_pb';
import {FrameData as FrameDataUdc, ViewNode as ViewNodeUdc,} from '@protos/viewcapture/udc/view_capture_pb';
import {WindowManagerTraceFileProto as WindowManagerTraceFileProtoUdc, WindowManagerTraceProto as WindowManagerTraceProtoUdc,} from '@protos/windowmanager/udc/windowmanagertrace_pb';
import {BinaryReader, ExtensionFieldInfo, Message} from 'google-protobuf';
import {DescriptorProto, EnumDescriptorProto, FieldDescriptorProto, FileDescriptorSet,} from 'google-protobuf/google/protobuf/descriptor_pb';

const WinscopeExtensionsImpl = {
  inputmethodClients: FrameworksBaseWinscopeExtensions.inputmethodClients,
  inputmethodService: FrameworksBaseWinscopeExtensions.inputmethodService,
  inputmethodManagerService:
    FrameworksBaseWinscopeExtensions.inputmethodManagerService,
  viewcapture: FrameworksBaseWinscopeExtensions.viewcapture,
  windowmanager: FrameworksBaseWinscopeExtensions.windowmanager,
  windowmanagerPatch: FrameworksBaseWinscopeExtensions.windowmanagerPatch,
  androidInputEvent: FrameworksNativeWinscopeExtensions.androidInputEvent,
  surfaceflingerLayersPatch:
    FrameworksNativeWinscopeExtensions.surfaceflingerLayersPatch,
};

// ts-protoc-gen has a bug where repeated extension fields are incorrectly typed.
// The following functions get around this bug by typecasting the extension fields.

/** protoc outputs repeated extension fields with a ".List" suffix, whereas ts-protoc-gen
 * does not add the suffix to the type definitions. The following function patches this
 * by adding the suffix to the type definitions where needed.
 * @param target field info to patch
 */
// tslint:disable-next-line:no-any
function patchExtensionAliases(targetFieldInfo: any) {
  if (!targetFieldInfo) return;
  for (const key of Object.keys(targetFieldInfo)) {
    if (!key.endsWith('List')) {
      continue;
    }
    const aliasKey = key.slice(0, -4);
    if (targetFieldInfo[aliasKey] === undefined) {
      targetFieldInfo[aliasKey] = targetFieldInfo[key];
    }
  }
}

patchExtensionAliases(FrameworksNativeInternedData);
patchExtensionAliases(FrameworksBaseInternedData);
patchExtensionAliases(FrameworksNativeWinscopeTracePacket);
patchExtensionAliases(FrameworksBaseWinscopeTracePacket);

export function setRepeatedExtension<T>(
  msg: Message,
  fieldInfo: ExtensionFieldInfo<T>,
  value: T[],
): void {
  if (!fieldInfo) {
    return;
  }
  msg.setExtension(fieldInfo as unknown as ExtensionFieldInfo<T[]>, value);
}

export function getRepeatedExtension<T>(
  msg: Message,
  fieldInfo: ExtensionFieldInfo<T>,
): T[] {
  if (!fieldInfo) {
    return [];
  }
  const ext = msg.getExtension(fieldInfo as unknown as ExtensionFieldInfo<T[]>);
  return ext ?? [];
}

export function getPerfettoDescriptorsFilePath(): string {
  return '';
}

export async function getPerfettoTraceDescriptors(_ = ''): Promise<{
  name: string;
  descriptors: FileDescriptorSet;
}> {
  const descriptors = FileDescriptorSet.deserializeBinary(
    perfettoTraceDescriptorsBin,
  );
  return {name: 'perfetto_descriptors', descriptors};
}

export function byteStringAsUint8Array(data: string | Uint8Array): Uint8Array {
  if (data instanceof Uint8Array) {
    return data;
  }
  return new TextEncoder().encode(data);
}

export {
  BinaryReader,
  DescriptorProto,
  EditorInfoProtoUdc,
  EnumDescriptorProto,
  ExportedDataUdc,
  ExtensionFieldInfo,
  FieldDescriptorProto,
  FileDescriptorSet,
  FrameDataUdc,
  FrameworksBaseInternedData,
  FrameworksBaseWinscopeTracePacket,
  FrameworksNativeInternedData,
  FrameworksNativeWinscopeTracePacket,
  InputConnectionCallProtoUdc,
  InputMethodClientsTraceFileProtoUdc,
  InputMethodClientsTraceProtoUdc,
  InputMethodManagerServiceTraceFileProtoUdc,
  InputMethodManagerServiceTraceProtoUdc,
  InputMethodServiceProtoUdc,
  InputMethodServiceTraceFileProtoUdc,
  InputMethodServiceTraceProtoUdc,
  LayersTraceFileProtoUdc,
  LayersTraceProtoUdc,
  PerfettoClockSnapshot,
  PerfettoHwcCompositionType,
  PerfettoInputMethodClientsTraceProto,
  PerfettoInputMethodManagerServiceTraceProto,
  PerfettoInputMethodServiceTraceProto,
  PerfettoInternedData,
  PerfettoInternedString,
  PerfettoLayersSnapshotProto,
  PerfettoLayerState,
  PerfettoProtoLogLevel,
  PerfettoProtoLogMessage,
  PerfettoProtoLogViewerConfig,
  PerfettoQueryArgs,
  PerfettoRegisterSqlPackageArgs,
  PerfettoResetTraceProcessorArgs,
  PerfettoShellHandlerMapping,
  PerfettoShellHandlerMappings,
  PerfettoShellTransition,
  PerfettoTrace,
  PerfettoTracePacket,
  PerfettoTraceProcessorRpc,
  PerfettoTraceProcessorRpcStream,
  PerfettoTransactionTraceEntry,
  PerfettoTransactionTraceFile,
  PerfettoTypedefExtension,
  PerfettoViewCapture,
  PerfettoWindowManagerServiceDumpProto,
  PerfettoWindowManagerTraceEntry,
  ProtoLogFileProtoUdc,
  ProtoLogMessageUdc,
  ShellHandlerMappingUdc,
  ShellTransitionProtoUdc,
  SoftInputWindowProtoUdc,
  TargetUdc,
  TransitionTraceProtoUdc,
  TransitionUdc,
  ViewNodeUdc,
  WindowDataUdc,
  WindowManagerTraceFileProtoUdc,
  WindowManagerTraceProtoUdc,
  WinscopeExtensions,
  WinscopeExtensionsImpl,
  WmShellTransitionTraceProtoUdc,
};

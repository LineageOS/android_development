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

/**
 * An enum for message types.
 */
export enum MessageType {
  UNKNOWN = 0,
  PING,
  PONG,
  BUGREPORT,
  TIMESTAMP,
  FILES,

  // Winscope-specific messages
  TEST_FAILURE_INFO = 1000,
}

/**
 * An enum for timestamp types.
 */
export enum TimestampType {
  UNKNOWN = 0,
  CLOCK_BOOTTIME,
  CLOCK_REALTIME,
}

/**
 * An interface for a message.
 */
export declare interface Message {
  type: MessageType;
}

/**
 * A ping message.
 */
export declare interface MessagePing extends Message {}

/**
 * A pong message.
 */
export declare interface MessagePong extends Message {}

/**
 * A bugreport message.
 */
export declare interface MessageBugReport extends Message {
  file: File;
  timestampNs?: bigint;
  timestampType?: TimestampType;
  issueId?: string;
}

/**
 * A timestamp message.
 */
export declare interface MessageTimestamp extends Message {
  timestampNs: bigint;
  timestampType?: TimestampType;
  sections?: string[];
}

/**
 * A files message.
 */
export declare interface MessageFiles extends Message {
  files: File[];
  timestampNs?: bigint;
  timestampType?: TimestampType;
}

/**
 * A test failure info message.
 */
export declare interface MessageTestFailureInfo extends Message {
  stackTrace?: string;
}

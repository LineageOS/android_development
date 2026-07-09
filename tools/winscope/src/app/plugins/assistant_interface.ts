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

import {InjectionToken} from '@angular/core';
import {TimestampConverter} from '@common/time/timestamp_converter';
import {WinscopeEventEmitter} from '@messaging/winscope_event_emitter';
import {Traces} from '@trace_api/traces';
import {TimelineData} from '@ui/timeline/timeline_data';

/**
 * Interface representing the request payload sent to the assistant server API.
 */
export declare interface AssistantRequest {
  messages: AssistantMessage[];
  model: string;
}

/** The role of the creator of a conversational turn. */
export type MessageRole = 'user'|'model';

/**
 * Interface representing a message structure sent to the server.
 */
export declare interface AssistantMessage {
  role: MessageRole;
  text?: string;
  thought?: string;
  toolCalls?: AssistantToolCall[];
  toolResponses?: AssistantToolResponse[];
}

/**
 * Interface representing a tool call sent to or received from the server.
 */
export declare interface AssistantToolCall {
  name: string;
  args: Record<string, unknown>;
}

/**
 * Interface representing a tool response sent to the server.
 */
export declare interface AssistantToolResponse {
  name: string;
  response: string;
  isError?: boolean;
}

/**
 * Interface representing the response payload received from the assistant
 * server API.
 */
export declare interface AssistantResponse {
  toolCalls?: AssistantToolCall[];
  toolCall?: AssistantToolCall;
  thought?: string;
  text?: string;
  thoughtSignature?: string;
}

/**
 * Interface representing a single chat message inside Winscope generative
 * assistant.
 */
export declare interface ChatMessage {
  role: MessageRole;
  text?: string;
  thought?: string;
  thoughtSignature?: string;
  toolCall?: AssistantToolCall;
  toolResponse?: AssistantToolResponse;
  toolCalls?: AssistantToolCall[];
  toolResponses?: AssistantToolResponse[];
  steps?: Array<{
    thought?: string;
    thoughtSignature?: string;
    toolCalls?: AssistantToolCall[];
    toolResponses?: AssistantToolResponse[];
  }>;
  isLoading?: boolean;
  completed?: boolean;
  isError?: boolean;
  errorDetails?: string;
}

/**
 * Interface that provides access to the current session state/data.
 */
export interface SessionStateProvider {
  /**
   * Returns the timeline data structure.
   */
  getTimelineData(): TimelineData;

  /**
   * Returns the converter for translating between different timestamp formats.
   */
  getTimestampConverter(): TimestampConverter;

  /**
   * Returns the traces currently loaded in the session.
   * Throws an error if traces have not been loaded yet.
   */
  getTraces(): Traces;

  /**
   * True if this is a fallback state provider (e.g. mock or placeholder).
   */
  isFallback?: boolean;
}

/**
 * Interface implementing interaction with the generative AI service.
 */
export interface AssistantInterface extends WinscopeEventEmitter {
  sendMessage(text: string, model: string, onUpdate: () => void): Promise<void>;
  getHistory(): ChatMessage[];
  retry(onUpdate: () => void): Promise<void>;
  setSessionStateProvider(provider: SessionStateProvider): void;
  clearHistory(): void;
  setHistory(history: ChatMessage[]): void;
}

/**
 * Interface representing a saved conversation item.
 */
export declare interface ConversationHistoryItem {
  id: string;
  title: string;
  messages: ChatMessage[];
}

/**
 * Token used to retrieve the registered AssistantService instance.
 */
export const ASSISTANT_SERVICE_TOKEN =
    new InjectionToken<AssistantInterface|null>('AssistantService', {
      providedIn: 'root',
      factory: () => null,
    });

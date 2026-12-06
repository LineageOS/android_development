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

import {ChangeDetectorRef, Component, inject} from '@angular/core';
import {assertDefined, assertUnreachable} from '@common/assert';
import {Timer} from '@common/time/timer';
import {getLogger, Logger} from '@compat/logging';
import {trySanitizeUrl} from '@compat/safevalues';
import {windowOpen} from '@compat/safevalues/dom';
import {Message, MessageFiles, MessageTimestamp, MessageType, TimestampType,} from '@cross_tool/messages';

@Component({
  selector: 'app-root',
  standalone: true,
  templateUrl: './app_component.ng.html',
})
/**
 * A mock remote tool that can be used to test the cross-tool communication protocol.
 */
export class AppComponent {
  static readonly TIMESTAMP_IN_BUGREPORT_MESSAGE = BigInt(
    '1670509911000000000',
  );
  static readonly TIMESTAMP_IN_FILES_MESSAGE = BigInt(15725894416);

  private winscope: Window | null = null;
  private target = this.getTargetUrl();
  private isWinscopeUp = false;
  private onMessagePongReceived: () => void = () => {};
  private readonly logger: Logger = getLogger('AppComponent');

  private changeDetectorRef = inject(ChangeDetectorRef);

  constructor() {
    window.addEventListener('message', (event) => {
      this.onMessageReceived(event);
    });
  }

  async onButtonOpenWinscopeClick() {
    this.target = this.getTargetUrl();
    this.openWinscope();
    await this.waitWinscopeUp();
  }

  async onButtonOpenWinscopeFromABTClick() {
    this.target = this.getTargetUrl() + '?source=openFromExtension';
    this.openWinscope();
    await this.waitWinscopeUp();
  }

  async onButtonSendBugreportClick(event: Event) {
    const file = await this.readInputFile(event);
    this.sendBugreport(file);
  }

  async onButtonSendFilesClick(event: Event) {
    const file = await this.readInputFile(event);
    this.sendFiles([file]);
  }

  onButtonSendRealtimeTimestampClick() {
    const inputTimestampElement = assertDefined(
      document.querySelector<HTMLInputElement>('.input-timestamp'),
    );
    this.sendTimestamp(
      BigInt(inputTimestampElement.value),
      TimestampType.CLOCK_REALTIME,
    );
  }

  onButtonSendBoottimeTimestampClick() {
    const inputTimestampElement = assertDefined(
      document.querySelector<HTMLInputElement>('.input-timestamp'),
    );
    this.sendTimestamp(
      BigInt(inputTimestampElement.value),
      TimestampType.CLOCK_BOOTTIME,
    );
  }

  private openWinscope() {
    this.printStatus('OPENING WINSCOPE');

    this.winscope = windowOpen(window, trySanitizeUrl(this.target));
    if (!this.winscope) {
      throw new Error('Failed to open winscope');
    }

    this.printStatus('OPENED WINSCOPE');
  }

  private async waitWinscopeUp() {
    this.printStatus('WAITING WINSCOPE UP');

    const promise = new Promise<void>((resolve) => {
      this.onMessagePongReceived = () => {
        this.isWinscopeUp = true;
        resolve();
      };
    });

    setTimeout(async () => {
      while (!this.isWinscopeUp) {
        assertDefined(this.winscope).postMessage(
          {type: MessageType.PING},
          this.target,
        );
        await new Timer(10).sleepMs();
      }
    }, 0);

    await promise;

    this.printStatus('DONE WAITING (WINSCOPE IS UP)');
  }

  private sendBugreport(file: File) {
    this.printStatus('SENDING BUGREPORT');

    assertDefined(this.winscope).postMessage(
      {
        type: MessageType.BUGREPORT,
        file,
        timestampNs: AppComponent.TIMESTAMP_IN_BUGREPORT_MESSAGE,
      },
      this.target,
    );

    this.printStatus('SENT BUGREPORT');
  }

  private sendFiles(files: File[]) {
    this.printStatus('SENDING FILES');

    const message: MessageFiles = {
      type: MessageType.FILES,
      files,
      timestampNs: AppComponent.TIMESTAMP_IN_FILES_MESSAGE,
      timestampType: TimestampType.CLOCK_BOOTTIME,
    };
    assertDefined(this.winscope).postMessage(message, this.target);

    this.printStatus('SENT FILES');
  }

  private sendTimestamp(value: bigint, type: TimestampType) {
    this.printStatus('SENDING TIMESTAMP');

    assertDefined(this.winscope).postMessage(
      {
        type: MessageType.TIMESTAMP,
        timestampNs: value,
        timestampType: type,
      },
      this.target,
    );

    this.printStatus('SENT TIMESTAMP');
  }

  private onMessageReceived(event: MessageEvent) {
    const message = event.data as Message;
    if (!message.type) {
      this.logger.warn(
        'Cross-tool protocol received unrecognized message: ' + message,
      );
      return;
    }

    switch (message.type) {
      case MessageType.PING:
        this.logger.warn(
          'Cross-tool protocol received unexpected ping message: ' + message,
        );
        break;
      case MessageType.PONG:
        this.onMessagePongReceived();
        break;
      case MessageType.BUGREPORT:
        this.logger.warn(
          'Cross-tool protocol received unexpected bugreport message: ' +
            message,
        );
        break;
      case MessageType.TIMESTAMP:
        this.logger.info(
          'Cross-tool protocol received timestamp message: ' + message,
        );
        this.onMessageTimestampReceived(message as MessageTimestamp);
        break;
      case MessageType.FILES:
        this.logger.warn(
          'Cross-tool protocol received unexpected files message: ' + message,
        );
        break;
      default:
        this.logger.warn(
          'Cross-tool protocol received unrecognized message: ' + message,
        );
        break;
    }
  }

  private onMessageTimestampReceived(message: MessageTimestamp) {
    let paragraph: HTMLParagraphElement | undefined;

    const timestampType = assertDefined(message.timestampType);
    switch (timestampType) {
      case TimestampType.UNKNOWN:
        throw new Error("Winscope shouldn't send timestamps with UNKNOWN type");
      case TimestampType.CLOCK_BOOTTIME: {
        paragraph = document.querySelector(
          '.paragraph-received-boottime-timestamp',
        ) as HTMLParagraphElement;
        break;
      }
      case TimestampType.CLOCK_REALTIME: {
        paragraph = document.querySelector(
          '.paragraph-received-realtime-timestamp',
        ) as HTMLParagraphElement;
        break;
      }
      default:
        assertUnreachable(timestampType);
    }

    paragraph.textContent = message.timestampNs.toString();
    this.changeDetectorRef.detectChanges();
  }

  private printStatus(status: string) {
    this.logger.info('STATUS: ' + status);
  }

  private async readInputFile(event: Event): Promise<File> {
    const files: FileList | null = (event?.target as HTMLInputElement)?.files;

    if (!files || !files[0]) {
      throw new Error('Failed to read input files');
    }

    return files[0];
  }

  private getTargetUrl(): string {
    return 'http://localhost:8080';
  }
}

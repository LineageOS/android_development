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

import {ParserCujs} from '@parsers/cujs/perfetto/parser_cujs';
import {ParserInputMethodClients} from '@parsers/input_method/parser_input_method_clients';
import {ParserInputMethodManagerService} from '@parsers/input_method/parser_input_method_manager_service';
import {ParserInputMethodService} from '@parsers/input_method/parser_input_method_service';
import {ParserKeyEvent} from '@parsers/input/parser_key_event';
import {ParserMotionEvent} from '@parsers/input/parser_motion_event';
import {ParserProtolog} from '@parsers/protolog/parser_protolog';
import {ParserSurfaceFlinger} from '@parsers/surface_flinger/parser_surface_flinger';
import {ParserTransactions} from '@parsers/transactions/parser_transactions';
import {ParserTransitions} from '@parsers/transitions/parser_transitions';
import {ParserViewCapture} from '@parsers/view_capture/parser_view_capture';
import {ParserWindowManager} from '@parsers/window_manager/parser_window_manager';

import {PerfettoParserFactory} from './perfetto_parser_factory';

// This extraction resolves a circular dependency between the parser factory and the file loader.
export function createStandardPerfettoParserFactory(): PerfettoParserFactory {
  return new PerfettoParserFactory()
    .addParser(ParserInputMethodClients.createInstance)
    .addParser(ParserInputMethodManagerService.createInstance)
    .addParser(ParserInputMethodService.createInstance)
    .addParser(ParserProtolog.createInstance)
    .addParser(ParserSurfaceFlinger.createInstance)
    .addParser(ParserTransactions.createInstance)
    .addParser(ParserTransitions.createInstance)
    .addParser(ParserViewCapture.createInstance)
    .addParser(ParserWindowManager.createInstance)
    .addParser(ParserMotionEvent.createInstance)
    .addParser(ParserKeyEvent.createInstance)
    .addParser(ParserCujs.createInstance);
}

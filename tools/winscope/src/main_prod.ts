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

// organize-imports-ignore
import '@angular/compiler';
import {globalConfig} from '@compat/global_config';
globalConfig.enableProdMode();

import {provideHttpClient, withInterceptorsFromDi} from '@angular/common/http';
import {enableProdMode, ErrorHandler, provideZoneChangeDetection,} from '@angular/core';
import {bootstrapApplication} from '@angular/platform-browser';
import {provideAnimations} from '@angular/platform-browser/animations';
import {AppComponent} from '@app/app_component';
import {GlobalErrorHandler} from '@app/global_error_handler';
import {getLogger} from '@compat/logging';

enableProdMode();

bootstrapApplication(AppComponent, {
  providers: [
    provideZoneChangeDetection({eventCoalescing: true}),
    provideAnimations(),
    provideHttpClient(withInterceptorsFromDi()),
    {provide: ErrorHandler, useClass: GlobalErrorHandler},
  ],
}).catch((e) => getLogger('main').error(e));

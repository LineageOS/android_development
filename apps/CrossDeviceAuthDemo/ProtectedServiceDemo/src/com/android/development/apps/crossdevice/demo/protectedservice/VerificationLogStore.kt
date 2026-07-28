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

package com.android.development.apps.crossdevice.demo.protectedservice

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import javax.inject.Inject
import javax.inject.Singleton

/** In-memory store for verification log messages and authentication results. */
@Singleton
class VerificationLogStore @Inject constructor() {
    private val _logs = MutableStateFlow<List<String>>(emptyList())
    /** Exposes the list of log messages. */
    val logs: StateFlow<List<String>> = _logs

    private val _lastAuthResult = MutableStateFlow<Boolean?>(null)
    /** Exposes the last authentication result. */
    val lastAuthResult: StateFlow<Boolean?> = _lastAuthResult

    private val _lastRequestUuid = MutableStateFlow<String?>(null)
    /** Exposes the last authentication request UUID. */
    val lastRequestUuid: StateFlow<String?> = _lastRequestUuid

    /** Adds a log message to the log store. */
    fun addLog(log: String) {
        _logs.value = _logs.value + log
    }

    /** Sets the last authentication result and request UUID. */
    fun setAuthResult(success: Boolean, uuid: String) {
        _lastAuthResult.value = success
        _lastRequestUuid.value = uuid
    }

    /** Clears all logs from the log store. */
    fun clearLogs() {
        _logs.value = emptyList()
    }
}

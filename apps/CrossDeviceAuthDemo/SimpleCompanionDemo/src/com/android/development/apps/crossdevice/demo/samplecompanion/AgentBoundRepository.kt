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

package com.android.development.apps.crossdevice.demo.samplecompanion

import android.util.Log
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Repository tracking whether an agent application is bound to the companion service.
 *
 * This example companion app uses this state to keep a transport connection open to the agent app
 * when it's running. A real companion may not want to keep this connection open and may need a more
 * complex solution to avoid battery drain.
 */
@Singleton
class AgentBoundRepository @Inject constructor() {
    private val TAG = "AgentBoundRepository"

    private val _isAgentBound = MutableStateFlow(false)
    /** Whether an agent app is currently bound to the companion service. */
    val isAgentBound: StateFlow<Boolean> = _isAgentBound.asStateFlow()

    private val _agentRole = MutableStateFlow(ICompanionStatusService.ROLE_UNKNOWN)
    /** The role of the agent app bound to the companion service from [ICompanionStatusService]. */
    val agentRole: StateFlow<Int> = _agentRole.asStateFlow()

    /** Sets the agent bound state. */
    fun setAgentBound(bound: Boolean) {
        Log.i(TAG, "setAgentBound: $bound")
        _isAgentBound.value = bound
    }

    /** Sets the agent role from [ICompanionStatusService]. */
    fun setAgentRole(role: Int) {
        Log.i(TAG, "setAgentRole: $role")
        _agentRole.value = role
    }
}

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

package com.android.development.apps.crossdevice.demo.agentsource

import android.companion.AssociationInfo
import android.companion.DeviceId
import androidx.compose.ui.graphics.ImageBitmap
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import java.util.UUID
import java.util.concurrent.Executor
import javax.inject.Inject

/** UI state for SendingAgentAppDemo. */
data class SendingAgentUiState(
    val associations: List<AssociationInfo> = emptyList(),
    val token: String? = null,
    val qrBitmap: ImageBitmap? = null,
    val status: String = "Idle",
    val error: String? = null,
    val isProtectedServiceBound: Boolean = false,
    val isMasqueradeEnabled: Boolean = true,
    val ttlRemainingSeconds: Int = 0
)

/** ViewModel managing UI state for generating cross-device auth tokens. */
@HiltViewModel
class SendingAgentViewModel @Inject constructor(
    private val repository: SendingAgentRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(SendingAgentUiState())
    val uiState: StateFlow<SendingAgentUiState> = _uiState.asStateFlow()
    private var ttlJob: Job? = null

    init {
        viewModelScope.launch {
            repository.associations.collect { assocList ->
                _uiState.update { it.copy(associations = assocList) }
            }
        }

        viewModelScope.launch {
            repository.isProtectedServiceBound.collect { isBound ->
                _uiState.update { it.copy(isProtectedServiceBound = isBound) }
                if (isBound) {
                    checkMasqueradeState()
                }
            }
        }

        checkMasqueradeState()
    }

    fun refreshAssociations() {
        repository.loadAssociations()
        checkMasqueradeState()
    }

    fun checkMasqueradeState() {
        val enabled = repository.isMasqueradeEnabled()
        _uiState.update { it.copy(isMasqueradeEnabled = enabled) }
    }

    /**
     * Resets the token and TTL to the default state.
     */
    fun resetToken() {
        ttlJob?.cancel()
        ttlJob = null
        _uiState.update {
            it.copy(
                token = null,
                qrBitmap = null,
                ttlRemainingSeconds = 0,
                status = "Idle",
                error = null
            )
        }
    }

    /**
     * Generates an authentication token for the given [associationToken] and [deviceId].
     *
     * [deviceId] is used to force masquerade mode if provided.
     */
    fun generateAuthToken(associationToken: UUID, deviceId: DeviceId?, executor: Executor) {
        _uiState.update { it.copy(status = "Generating token...", error = null) }

        repository.generateAuthToken(associationToken, deviceId, executor) { tokenResult, err ->
            if (err != null) {
                ttlJob?.cancel()
                _uiState.update {
                    it.copy(
                        status = "Failed",
                        error = err,
                        token = null,
                        qrBitmap = null,
                        ttlRemainingSeconds = 0
                    )
                }
            } else {
                val qrBitmap = tokenResult?.let { repository.generateQrCodeBitmap(it, 512) }
                _uiState.update {
                    it.copy(
                        status = "Token generated",
                        token = tokenResult,
                        qrBitmap = qrBitmap,
                        error = null
                    )
                }
                startTtlCountdown(300)
            }
        }
    }

    private fun startTtlCountdown(initialSeconds: Int = 300) {
        ttlJob?.cancel()

        ttlJob = viewModelScope.launch {
            var remaining = initialSeconds
            while (remaining > 0) {
                _uiState.update { it.copy(ttlRemainingSeconds = remaining) }
                delay(1000)
                remaining--
            }
            _uiState.update {
                it.copy(
                    ttlRemainingSeconds = 0,
                    status = "Token Expired",
                    token = null,
                    qrBitmap = null
                )
            }
        }
    }
}

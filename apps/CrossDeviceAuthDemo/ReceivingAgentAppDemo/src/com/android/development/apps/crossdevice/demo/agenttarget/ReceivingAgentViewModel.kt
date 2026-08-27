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

package com.android.development.apps.crossdevice.demo.agenttarget

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** UI state for ReceivingAgentAppDemo. */
data class ReceivingAgentUiState(
    val token: String? = null,
    val verificationResult: String? = null,
    val verificationError: String? = null,
    val authenticatedMessage: String? = null,
    val isProtectedServiceBound: Boolean = false
)

/** ViewModel managing UI state for receiving and verifying cross-device auth tokens. */
@HiltViewModel
class ReceivingAgentViewModel @Inject constructor(
    private val repository: ReceivingAgentRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(ReceivingAgentUiState())
    val uiState: StateFlow<ReceivingAgentUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            repository.isProtectedServiceBound.collect { isBound ->
                _uiState.update { it.copy(isProtectedServiceBound = isBound) }
            }
        }
    }

    /**
     * Updates the token in the UI state when the user inputs a new token.
     */
    fun onTokenChanged(token: String) {
        _uiState.update { it.copy(token = token) }
    }

    /**
     * Resets the UI state to its initial values.
     */
    fun resetState() {
        _uiState.update {
            it.copy(
                token = null,
                verificationResult = null,
                verificationError = null,
                authenticatedMessage = null
            )
        }
    }

    /**
     * Verifies the active token and updates the UI to inform the user of the result.
     */
    fun verifyActiveToken() {
        val currentToken = _uiState.value.token ?: return
        _uiState.update {
            it.copy(
                verificationResult = "Verifying...",
                verificationError = null,
                authenticatedMessage = null
            )
        }

        repository.verifyToken(currentToken) { success, errorMsg, authenticatedMessage ->
            if (success) {
                _uiState.update {
                    it.copy(
                        verificationResult = "Access Granted!",
                        verificationError = null,
                        authenticatedMessage = authenticatedMessage
                    )
                }
            } else {
                _uiState.update {
                    it.copy(
                        verificationResult = "Access Denied",
                        verificationError = errorMsg,
                        authenticatedMessage = null
                    )
                }
            }
        }
    }
}

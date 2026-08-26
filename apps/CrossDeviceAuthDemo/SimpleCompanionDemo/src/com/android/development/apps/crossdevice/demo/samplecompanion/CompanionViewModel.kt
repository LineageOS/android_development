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

import android.companion.AssociationInfo
import android.content.IntentSender
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.concurrent.Executor
import javax.inject.Inject

/** UI state for SimpleCompanionDemo. */
data class CompanionUiState(
    val associations: List<AssociationInfo> = emptyList(),
    val status: String = "Idle",
    val isTrustPairingEnabled: Boolean = true
)

/** ViewModel managing UI state and device association requests for SimpleCompanionDemo. */
@HiltViewModel
class CompanionViewModel @Inject constructor(
    private val repository: CompanionRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        CompanionUiState(isTrustPairingEnabled = repository.isTrustPairingEnabled())
    )
    val uiState: StateFlow<CompanionUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            repository.associations.collect { assocList ->
                _uiState.update {
                    it.copy(
                        associations = assocList,
                        isTrustPairingEnabled = repository.isTrustPairingEnabled()
                    )
                }
            }
        }
        refreshAssociations()
    }

    fun refreshAssociations() {
        repository.refreshAssociations()
    }

    fun startAssociation(executor: Executor, onIntentSender: (IntentSender) -> Unit) {
        _uiState.update { it.copy(status = "Scanning...") }
        repository.associate(
            executor = executor,
            onIntentSender = onIntentSender,
            onFailure = { errorMsg ->
                _uiState.update { it.copy(status = "Failed: $errorMsg") }
            }
        )
    }

    fun onAssociationResult(isSuccess: Boolean) {
        if (isSuccess) {
            _uiState.update { it.copy(status = "Association successful") }
            repository.refreshAssociations()
        } else {
            _uiState.update { it.copy(status = "Association failed or cancelled") }
        }
    }

    fun requestTrustPairing(
        associationId: Int,
        executor: Executor,
        onIntentSender: (IntentSender) -> Unit
    ) {
        _uiState.update { it.copy(status = "Requesting trust pairing for $associationId...") }
        repository.requestTrustPairing(
            associationId = associationId,
            executor = executor,
            onIntentSender = onIntentSender,
            onSuccess = { updatedAssoc ->
                _uiState.update {
                    it.copy(
                        status = "Device ${updatedAssoc.id} trusted with Screen Automation",
                        associations = repository.associations.value
                    )
                }
            },
            onFailure = { errorMsg ->
                _uiState.update { it.copy(status = "Trust pairing failed: $errorMsg") }
            }
        )
    }

    fun disassociate(associationId: Int) {
        repository.disassociate(associationId)
        _uiState.update {
            it.copy(
                status = "Disassociated $associationId",
                associations = repository.associations.value
            )
        }
    }

    fun disassociateAll() {
        repository.disassociateAll()
        _uiState.update {
            it.copy(
                status = "All associations removed",
                associations = repository.associations.value
            )
        }
    }
}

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

package com.android.development.apps.crossdeviceauth.debug

import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import android.content.IntentSender
import android.bluetooth.BluetoothDevice
import android.os.OutcomeReceiver
import android.security.authenticationpolicy.CrossDeviceAuthenticationException
import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import java.nio.ByteBuffer
import java.util.UUID

private const val TAG = "OriginatorViewModel"

/** UI state for the originator device. */
data class OriginatorUiState(
    val connectionStatus: ConnectionStatus = ConnectionStatus.Disconnected,
    val generatedToken: String = "None Generated Yet",
    val isSendRequestEnabled: Boolean = false,
    val isAssociateEnabled: Boolean = true,
    val isDisassociateEnabled: Boolean = false,
    val associationIntentSender: IntentSender? = null,
    val masqueradeConfig: MasqueradeConfig = MasqueradeConfig()
)

/** Connection status of the device. */
sealed class ConnectionStatus {
    object Disconnected : ConnectionStatus()
    object PairingRequired : ConnectionStatus()
    data class Connected(val deviceName: String) : ConnectionStatus()
}

/** ViewModel for the originator device. */
@HiltViewModel
class OriginatorViewModel @Inject constructor(
    private val authRepository: CrossDeviceAuthRepository,
    private val masqueradeRepository: MasqueradeRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(OriginatorUiState())
    /** The UI state of the originator device. */
    val uiState: StateFlow<OriginatorUiState> = _uiState.asStateFlow()

    private var activeAssociation: DemoDevice? = null
    private var isGenerating = false

    init {
        viewModelScope.launch {
            authRepository.associations.collectLatest { associations ->
                updateStateWithAssociations(associations)
            }
        }

        viewModelScope.launch {
            authRepository.bondStateChanged.collectLatest {
                updateBondState()
            }
        }

        viewModelScope.launch {
            masqueradeRepository.masqueradeConfigFlow.collectLatest { config ->
                _uiState.value = _uiState.value.copy(masqueradeConfig = config)
            }
        }

    }

    private fun updateSendButtonState() {
        val isConnected = _uiState.value.connectionStatus is ConnectionStatus.Connected
        _uiState.value = _uiState.value.copy(
            isSendRequestEnabled = isConnected && !isGenerating
        )
    }

    private fun updateBondState() {
        val assoc = activeAssociation
        if (assoc != null) {
            val name = assoc.displayName
            val mac = assoc.macAddress
            val bondState =
                if (mac != null) {
                    authRepository.getBondState(mac)
                } else {
                    BluetoothDevice.BOND_NONE
                }
            val isPaired = bondState == BluetoothDevice.BOND_BONDED

            _uiState.value = _uiState.value.copy(
                connectionStatus = if (isPaired) {
                    ConnectionStatus.Connected(name)
                } else {
                    ConnectionStatus.PairingRequired
                },
                isAssociateEnabled = false,
                isDisassociateEnabled = true
            )
            updateSendButtonState()
        } else {
            val hasBond = authRepository.hasBondedDevicesMatchingPattern()
            _uiState.value = _uiState.value.copy(
                connectionStatus = ConnectionStatus.Disconnected,
                isSendRequestEnabled = false,
                isAssociateEnabled = hasBond,
                isDisassociateEnabled = false
            )
        }
    }

    private fun updateStateWithAssociations(associations: List<DemoDevice>) {
        if (associations.isNotEmpty()) {
            activeAssociation = associations.first()
        } else {
            activeAssociation = null
        }
        updateBondState()
    }

    /** Starts the association process with the connected device. */
    fun associateDevice() {
        viewModelScope.launch {
            try {
                val intentSender = authRepository.associate()
                _uiState.value = _uiState.value.copy(associationIntentSender = intentSender)
            } catch (e: Exception) {
                Log.e(TAG, "Association failed", e)
            }
        }
    }

    /** Removes the association intent sender from the UI state. */
    fun consumeAssociationIntentSender() {
        _uiState.value = _uiState.value.copy(associationIntentSender = null)
    }

    /** Removes the active association. */
    fun removeAssociation() {
        val assoc = activeAssociation ?: return
        authRepository.disassociate(assoc.associationId)
    }

    /** Sends an authentication request to the active association. */
    fun sendAuthRequest() {
        val assoc = activeAssociation ?: return

        Log.i(TAG, "sendAuthRequest: repository hash=${authRepository.hashCode()}")
        _uiState.value = _uiState.value.copy(generatedToken = "Generating...")
        isGenerating = true
        updateSendButtonState()

        viewModelScope.launch {
            try {
                val uuidBytes = authRepository.createCrossDeviceAuthenticationRequest(assoc.associationId)
                val buffer = ByteBuffer.wrap(uuidBytes)
                val uuid = UUID(buffer.long, buffer.long)
                _uiState.value = _uiState.value.copy(generatedToken = uuid.toString())
            } catch (e: CrossDeviceAuthenticationException) {
                _uiState.value = _uiState.value.copy(generatedToken = "Error: ${e.message} (${e.errorCode})")
                authRepository.disconnectTransport(assoc.associationId)
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(generatedToken = "Error: ${e.message}")
                authRepository.disconnectTransport(assoc.associationId)
            } finally {
                isGenerating = false
                updateSendButtonState()
            }
        }
    }

    /** Sets whether masquerade mode is enabled. */
    fun setMasqueradeEnabled(enabled: Boolean) {
        val current = _uiState.value.masqueradeConfig
        if (enabled) {
            masqueradeRepository.saveMasqueradeConfig(current.copy(isEnabled = true))
        } else {
            masqueradeRepository.resetMasqueradeConfig()
        }
    }

    /** Updates the masquerade configuration. */
    fun updateMasqueradeConfig(config: MasqueradeConfig) {
        masqueradeRepository.saveMasqueradeConfig(config)
    }

    /** Sets the app role and disconnects transport if it changed. */
    fun setRole(role: CrossDeviceAuthRepository.AppRole) {
        if (authRepository.role != role) {
            authRepository.role = role
            authRepository.disconnectAll()
        }
    }
}

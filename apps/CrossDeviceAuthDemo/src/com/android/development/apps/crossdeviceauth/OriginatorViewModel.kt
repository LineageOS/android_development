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
    val isPairingRequired: Boolean = false,
    val associationIntentSender: IntentSender? = null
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
    private val repository: CrossDeviceAuthRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(OriginatorUiState())
    /** The UI state of the originator device. */
    val uiState: StateFlow<OriginatorUiState> = _uiState.asStateFlow()

    private var activeAssociation: DemoDevice? = null

    init {
        viewModelScope.launch {
            repository.associations.collectLatest { associations ->
                updateStateWithAssociations(associations)
            }
        }

        viewModelScope.launch {
            repository.bondStateChanged.collectLatest { (address, bondState) ->
                val activeMac = activeAssociation?.macAddress?.uppercase()
                if (address.uppercase() == activeMac) {
                    val isPaired = bondState == BluetoothDevice.BOND_BONDED
                    _uiState.value = _uiState.value.copy(
                        connectionStatus = if (isPaired) {
                            ConnectionStatus.Connected(activeAssociation?.displayName ?: "Unknown Device")
                        } else {
                            ConnectionStatus.PairingRequired
                        },
                        isPairingRequired = !isPaired,
                        isSendRequestEnabled = isPaired
                    )
                }
            }
        }
    }

    private fun updateStateWithAssociations(associations: List<DemoDevice>) {
        if (associations.isNotEmpty()) {
            val firstAssoc = associations.first()
            activeAssociation = firstAssoc
            val name = firstAssoc.displayName
            val mac = firstAssoc.macAddress
            val bondState = if (mac != null) repository.getBondState(mac) else BluetoothDevice.BOND_NONE
            val isPaired = bondState == BluetoothDevice.BOND_BONDED

            _uiState.value = OriginatorUiState(
                connectionStatus = if (isPaired) ConnectionStatus.Connected(name) else ConnectionStatus.PairingRequired,
                isSendRequestEnabled = isPaired,
                isAssociateEnabled = false,
                isDisassociateEnabled = true,
                isPairingRequired = !isPaired
            )
        } else {
            activeAssociation = null
            _uiState.value = OriginatorUiState(
                connectionStatus = ConnectionStatus.Disconnected,
                isSendRequestEnabled = false,
                isAssociateEnabled = true,
                isDisassociateEnabled = false,
                isPairingRequired = false
            )
        }
    }

    /** Initiates pairing with the active association if needed. */
    fun initiatePairing() {
        val mac = activeAssociation?.macAddress ?: return
        repository.initiatePairing(mac)
    }

    /** Starts the association process with the connected device. */
    fun associateDevice() {
        viewModelScope.launch {
            try {
                val intentSender = repository.associate()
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
        repository.disassociate(assoc.associationId)
    }

    /** Sends an authentication request to the active association. */
    fun sendAuthRequest() {
        val assoc = activeAssociation ?: return

        _uiState.value = _uiState.value.copy(generatedToken = "Generating...")

        viewModelScope.launch {
            try {
                val uuidBytes = repository.createCrossDeviceAuthenticationRequest(assoc.associationId)
                val buffer = ByteBuffer.wrap(uuidBytes)
                val uuid = UUID(buffer.long, buffer.long)
                repository.pendingUuidToSend = uuidBytes
                _uiState.value = _uiState.value.copy(generatedToken = uuid.toString())
            } catch (e: CrossDeviceAuthenticationException) {
                _uiState.value = _uiState.value.copy(generatedToken = "Error: ${e.message} (${e.errorCode})")
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(generatedToken = "Error: ${e.message}")
            }
        }
    }
}

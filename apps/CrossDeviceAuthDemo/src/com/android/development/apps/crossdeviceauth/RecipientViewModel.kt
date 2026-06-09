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
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import android.content.IntentSender
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import android.bluetooth.BluetoothDevice
import android.security.authenticationpolicy.CrossDeviceAuthenticatedMessage
import android.security.authenticationpolicy.CrossDeviceAuthenticationException
import java.nio.ByteBuffer
import java.util.UUID

/** UI state for the recipient device. */
data class RecipientUiState(
    val connectionStatus: ConnectionStatus = ConnectionStatus.Disconnected,
    val inputUuid: String = "",
    val verificationOutcome: String = "",
    val outcomeColor: Color = Color.Black,
    val isVerifyEnabled: Boolean = false,
    val isDisassociateEnabled: Boolean = false,
    val isPairingRequired: Boolean = false
)

/** ViewModel for the recipient device. */
@HiltViewModel
class RecipientViewModel @Inject constructor(
    private val repository: CrossDeviceAuthRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(RecipientUiState())
    /** The UI state of the recipient device. */
    val uiState: StateFlow<RecipientUiState> = _uiState.asStateFlow()

    /** Exposes the association pending flow from repository. */
    val associationPendingFlow: SharedFlow<IntentSender> = repository.associationPendingFlow

    private var activeAssociation: DemoDevice? = null
    private var sharedRemoteDeviceMac: String = ""

    init {
        viewModelScope.launch {
            repository.associations.collectLatest { associations ->
                updateStateWithAssociations(associations)
            }
        }

        viewModelScope.launch {
            repository.uuidReceived.collectLatest { (uuid, mac) ->
                sharedRemoteDeviceMac = mac
                _uiState.value = _uiState.value.copy(
                    inputUuid = uuid,
                    isVerifyEnabled = true
                )
                updateBondState()
            }
        }

        viewModelScope.launch {
            repository.bondStateChanged.collectLatest { (address, bondState) ->
                val activeMac = activeAssociation?.macAddress?.uppercase()
                    ?: sharedRemoteDeviceMac.uppercase()
                if (address.uppercase() == activeMac) {
                    val isPaired = bondState == BluetoothDevice.BOND_BONDED
                    _uiState.value = _uiState.value.copy(
                        connectionStatus = if (isPaired) {
                            ConnectionStatus.Connected(activeAssociation?.displayName ?: "Unknown Device")
                        } else {
                            ConnectionStatus.PairingRequired
                        },
                        isPairingRequired = !isPaired,
                        isVerifyEnabled = isPaired && _uiState.value.inputUuid.isNotEmpty()
                    )
                }
            }
        }
    }

    private fun updateStateWithAssociations(associations: List<DemoDevice>) {
        if (associations.isNotEmpty()) {
            val firstAssoc = associations.first()
            activeAssociation = firstAssoc
            updateBondState()
        } else {
            activeAssociation = null
            _uiState.value = _uiState.value.copy(
                connectionStatus = ConnectionStatus.Disconnected,
                isDisassociateEnabled = false,
                isPairingRequired = false,
                isVerifyEnabled = false
            )
        }
    }

    private fun updateBondState() {
        val mac = activeAssociation?.macAddress?.uppercase()
            ?: sharedRemoteDeviceMac.takeIf { it.isNotEmpty() }?.uppercase()
        if (mac != null) {
            val bondState = repository.getBondState(mac)
            val isPaired = bondState == BluetoothDevice.BOND_BONDED
            val name = activeAssociation?.displayName ?: "Associated Device"

            _uiState.value = _uiState.value.copy(
                connectionStatus = if (isPaired) ConnectionStatus.Connected(name) else ConnectionStatus.PairingRequired,
                isPairingRequired = !isPaired,
                isDisassociateEnabled = activeAssociation != null,
                isVerifyEnabled = isPaired && _uiState.value.inputUuid.isNotEmpty()
            )
        }
    }

    /** Updates the input UUID from the originator device. */
    fun updateInputUuid(uuid: String) {
        val isConnected = _uiState.value.connectionStatus is ConnectionStatus.Connected
        _uiState.value = _uiState.value.copy(
            inputUuid = uuid,
            isVerifyEnabled = isConnected && uuid.isNotEmpty()
        )
    }

    /** Initiates pairing with the active association if needed. */
    fun initiatePairing() {
        val mac = activeAssociation?.macAddress
            ?: sharedRemoteDeviceMac.takeIf { it.isNotEmpty() } ?: return
        repository.initiatePairing(mac)
    }

    /** Removes the active association. */
    fun removeAssociation() {
        val assoc = activeAssociation ?: return
        repository.disassociate(assoc.associationId)
    }

    /** Verifies the input UUID from the originator device. */
    fun verifyAuthRequest() {
        val inputUuid = _uiState.value.inputUuid
        if (inputUuid.isEmpty()) return

        val uuid: UUID
        try {
            uuid = UUID.fromString(inputUuid.trim())
        } catch (e: Exception) {
            _uiState.value = _uiState.value.copy(
                verificationOutcome = "Invalid UUID format",
                outcomeColor = Color.Red
            )
            return
        }

        val uuidBytes = ByteBuffer.allocate(16).apply {
            putLong(uuid.mostSignificantBits)
            putLong(uuid.leastSignificantBits)
        }.array()

        _uiState.value = _uiState.value.copy(
            verificationOutcome = "Verifying request...",
            outcomeColor = Color.Gray
        )

        viewModelScope.launch {
            try {
                val message = repository.parseCrossDeviceAuthenticationRequest(uuidBytes)
                _uiState.value = _uiState.value.copy(
                    verificationOutcome = "VERIFICATION SUCCESS\nAuthenticated Package:\n${message.callingPackage.packageName}",
                    outcomeColor = Color(0xFF4CAF50)
                )
            } catch (e: CrossDeviceAuthenticationException) {
                _uiState.value = _uiState.value.copy(
                    verificationOutcome = "VERIFICATION FAILED\nReason:\n${e.message} (${e.errorCode})",
                    outcomeColor = Color.Red
                )
            } catch (e: Exception) {
                _uiState.value = _uiState.value.copy(
                    verificationOutcome = "VERIFICATION FAILED\nReason:\n${e.message}",
                    outcomeColor = Color.Red
                )
            }
        }
    }
}

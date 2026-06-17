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

import android.companion.AssociationInfo
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import android.companion.ActionRequest
import android.companion.ActionResult
import android.companion.CompanionDeviceService
import android.companion.CompanionDeviceManager
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Intent
import android.util.Log
import java.nio.ByteBuffer
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import android.content.BroadcastReceiver
import android.content.Context
import android.content.IntentFilter
import android.bluetooth.BluetoothDevice
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.delay
import kotlin.coroutines.resume

private const val TAG = "DemoCompanionService"

/**
 * Companion device service for the cross-device authentication demo app.
 *
 * This service is used by the Verifier device (typically a phone) in a
 * cross-device authentication scenario. When the Originator device
 * (typically a watch, car, etc.) invokes a method like
 * {@link AuthenticationPolicyManager#createCrossDeviceAuthenticationRequest},
 * Android notifies the Verifier device through its association with the
 * {@link CompanionDeviceManager}.
 *
 * The Verifier device **must** immediately attach a transport to the
 * Originator to ensure that it can send the encrypted metadata to the
 * Verifier, which is done here in {@link handleActivateTransport}.
 *
 * The Originator device **must** also immediately attach a transport to the
 * Verifier to complete the connection, which is done in the
 * {@link CrossDeviceAuthRepository} class.
 *
 * This example app also sends a UUID (the cross-device authentication
 * token) from the Originator device when the transport is activated. This
 * may or may not be done in a real use case. The Originator is free to
 * choose other means to transmit the token to the Verifier device, such as
 * external communication channels, QR codes, etc.
 */
@AndroidEntryPoint(value = CompanionDeviceService::class)
class DemoCompanionService : Hilt_DemoCompanionService() {
    @Inject lateinit var repository: CrossDeviceAuthRepository
    private val bgScope = CoroutineScope(Dispatchers.IO)

    private val companionDeviceManager by lazy {
        getSystemService(CompanionDeviceManager::class.java)
    }

    override fun onActionRequested(associationInfo: AssociationInfo, request: ActionRequest) {
        Log.i(TAG, "onActionRequested: associationId=${associationInfo.id}, request=$request")

        if (request.action == ActionRequest.REQUEST_TRANSPORT) {
            when (request.operation) {
                ActionRequest.OP_ACTIVATE -> {
                    if (repository.role == CrossDeviceAuthRepository.AppRole.ORIGINATOR && repository.isInitiator) {
                        handleActivateTransport(associationInfo)
                    } else {
                        Log.i(TAG, "Ignoring OP_ACTIVATE: role=${repository.role}, isInitiator=${repository.isInitiator}")
                        notifyResult(
                            associationInfo.id,
                            ActionResult.RESULT_FAILED_TO_ACTIVATE
                        )
                    }
                }
                ActionRequest.OP_DEACTIVATE -> {
                    handleDeactivateTransport(associationInfo.id)
                }
            }
        }
    }

    private fun handleActivateTransport(associationInfo: AssociationInfo) {
        val mac = associationInfo.deviceMacAddress?.toString() ?:
            associationInfo.deviceId?.customId
        if (mac == null) {
            Log.e(TAG, "Failed to activate transport: MAC is null")
            notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
            return
        }

        bgScope.launch {
            try {
                val bluetoothManager = getSystemService(BluetoothManager::class.java)
                val adapter = bluetoothManager?.adapter
                val device = adapter?.getRemoteDevice(mac.uppercase()) ?:
                    throw IllegalStateException("Failed to get remote device for $mac")

                if (device.bondState != BluetoothDevice.BOND_BONDED) {
                    Log.i(TAG, "Device $mac is not bonded. Waiting for bond...")
                    val bonded = waitForBond(device)
                    if (!bonded) {
                        Log.e(TAG, "Bonding failed or timed out for $mac")
                        notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
                        return@launch
                    }
                    Log.i(TAG, "Device $mac is now bonded.")
                }

                Log.i(TAG, "Connecting to MAC: $mac...")
                try {
                    repository.activeSystemSocket?.close()
                } catch (e: Exception) {
                    Log.w(TAG, "Error closing old socket: ${e.message}")
                }

                val socket = device.createRfcommSocketToServiceRecord(SYSTEM_CHANNEL_RECORD.second)
                socket.connect()
                Log.i(TAG, "Connected to $mac successfully on System Channel")
                repository.activeSystemSocket = socket

                Log.i(TAG, "Attaching transport for associationId=${associationInfo.id}")
                attachSystemDataTransport(
                    associationInfo.id,
                    socket.inputStream,
                    socket.outputStream,
                )
                notifyResult(associationInfo.id, ActionResult.RESULT_ACTIVATED)
                Log.i(TAG, "Attached transport successfully")

            } catch (e: Exception) {
                Log.e(TAG, "Failed to connect/setup transport as client", e)

                repository.activeSystemSocket?.close()
                repository.activeSystemSocket = null

                notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
            }
        }
    }

    private fun handleDeactivateTransport(associationId: Int) {
        bgScope.launch {
            try {
                Log.i(TAG, "Deactivating transport for associationId=$associationId")
                repository.disconnectTransport(associationId)
            } catch (e: Exception) {
                Log.e(TAG, "Error deactivating transport", e)
            } finally {
                notifyResult(associationId, ActionResult.RESULT_DEACTIVATED)
            }
        }
    }

    private fun notifyResult(
        associationId: Int,
        @ActionResult.ResultCode resultCode: Int,
    ) {
        companionDeviceManager.notifyActionResult(
            associationId,
            ActionResult.Builder(ActionRequest.REQUEST_TRANSPORT, resultCode)
                .build(),
        )
    }

    private suspend fun waitForBond(device: BluetoothDevice): Boolean = suspendCancellableCoroutine { continuation ->
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                val dev = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
                if (dev == device) {
                    context.unregisterReceiver(this)

                    if (continuation.isActive) {
                        val state = intent.getIntExtra(
                            BluetoothDevice.EXTRA_BOND_STATE,
                            BluetoothDevice.ERROR
                        )
                        if (state == BluetoothDevice.BOND_BONDED) {
                            continuation.resume(true)
                        } else if (state == BluetoothDevice.BOND_NONE) {
                            val reason = intent.getIntExtra(
                                BluetoothDevice.EXTRA_UNBOND_REASON,
                                BluetoothDevice.ERROR
                            )
                            Log.w(TAG, "Bonding failed, state went to NONE, reason=$reason")
                            continuation.resume(false)
                        }
                    }
                }
            }
        }

        registerReceiver(
            receiver,
            IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED),
        )

        continuation.invokeOnCancellation {
            try {
                unregisterReceiver(receiver)
            } catch (e: Exception) { /* ignore */ }
        }

        bgScope.launch {
            delay(35_000)

            if (continuation.isActive) {
                Log.w(TAG, "Timeout waiting for bond")

                try {
                    unregisterReceiver(receiver)
                } catch (e: Exception) { /* ignore */ }

                continuation.resume(false)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()

        try {
            repository.activeSystemSocket?.close()
        } catch (e: Exception) { /* ignore */}
        try {
            repository.activeAppSocket?.close()
        } catch (e: Exception) { /* ignore */}
    }

    companion object {
        val SYSTEM_CHANNEL_RECORD =
            "CrossDeviceAuthSystem" to
            UUID.fromString("8df8d3e0-1c25-4b1f-937a-e4905d6dbf82")
    }
}

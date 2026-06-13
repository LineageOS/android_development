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
class DemoCompanionService : CompanionDeviceService() {
    private val bgScope = CoroutineScope(Dispatchers.IO)

    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")
    private var btSocket: BluetoothSocket? = null

    private val companionDeviceManager by lazy {
        getSystemService(CompanionDeviceManager::class.java)
    }

    override fun onActionRequested(associationInfo: AssociationInfo, request: ActionRequest) {
        Log.i(TAG, "onActionRequested: associationId=${associationInfo.id}, request=$request")

        if (request.action == ActionRequest.REQUEST_TRANSPORT) {
            when (request.operation) {
                ActionRequest.OP_ACTIVATE -> handleActivateTransport(associationInfo)
                ActionRequest.OP_DEACTIVATE -> handleDeactivateTransport(associationInfo)
            }
        }
    }

    private fun handleActivateTransport(associationInfo: AssociationInfo) {
        val mac = associationInfo.deviceMacAddress?.toString() ?: associationInfo.deviceId?.customId
        if (mac == null) {
            Log.e(TAG, "Cannot activate transport: MAC address is null")
            notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
            return
        }

        bgScope.launch {
            try {
                val bluetoothManager = getSystemService(BluetoothManager::class.java)
                val adapter = bluetoothManager?.adapter
                val device = adapter?.getRemoteDevice(mac.uppercase())

                if (device != null && device.bondState != BluetoothDevice.BOND_BONDED) {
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
                val socket = device?.createRfcommSocketToServiceRecord(SPP_UUID)
                if (socket == null) {
                    Log.e(TAG, "Failed to create socket")
                    notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
                    return@launch
                }
                socket.connect()

                Log.i(TAG, "Connected to $mac successfully")
                btSocket = socket

                // Read 16 bytes of UUID (token)
                val inputStream = socket.inputStream
                val buffer = ByteArray(16)
                var bytesRead = 0
                while (bytesRead < 16) {
                    val read = inputStream.read(buffer, bytesRead, 16 - bytesRead)
                    if (read == -1) break
                    bytesRead += read
                }

                if (bytesRead == 16) {
                    val byteBuffer = ByteBuffer.wrap(buffer)
                    val uuid = UUID(byteBuffer.long, byteBuffer.long)
                    Log.i(TAG, "Received UUID: $uuid")

                    // Broadcast to MainActivity to auto-populate UI
                    val intent = Intent(CrossDeviceAuthRepository.ACTION_UUID_RECEIVED).apply {
                        putExtra("uuid", uuid.toString())
                        putExtra("mac", mac)
                    }
                    sendBroadcast(intent)
                } else {
                    throw IllegalStateException("Failed to read 16 byte UUID")
                }

                Log.i(TAG, "We are Verifier. Attaching transport for associationId=${associationInfo.id}")
                attachSystemDataTransport(
                    associationInfo.id,
                    socket.inputStream,
                    socket.outputStream,
                )

                notifyResult(associationInfo.id, ActionResult.RESULT_ACTIVATED)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to establish transport", e)

                btSocket?.close()
                btSocket = null

                notifyResult(associationInfo.id, ActionResult.RESULT_FAILED_TO_ACTIVATE)
            }
        }
    }

    private fun handleDeactivateTransport(associationInfo: AssociationInfo) {
        bgScope.launch {
            try {
                Log.i(TAG, "Deactivating transport for associationId=${associationInfo.id}")

                detachSystemDataTransport(associationInfo.id)
                btSocket?.close()
                btSocket = null
            } catch (e: Exception) {
                Log.e(TAG, "Error deactivating transport", e)
            } finally {
                notifyResult(associationInfo.id, ActionResult.RESULT_DEACTIVATED)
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
                        val state = intent.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, BluetoothDevice.ERROR)
                        if (state == BluetoothDevice.BOND_BONDED) {
                            continuation.resume(true)
                        } else if (state == BluetoothDevice.BOND_NONE) {
                            Log.w(TAG, "Bonding failed, state went to NONE, reason=${intent.getIntExtra(BluetoothDevice.EXTRA_UNBOND_REASON, BluetoothDevice.ERROR)}")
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

        btSocket?.close()
    }
}

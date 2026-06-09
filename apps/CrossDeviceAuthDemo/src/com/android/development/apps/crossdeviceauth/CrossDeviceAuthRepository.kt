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

import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import android.companion.AssociationInfo
import android.companion.AssociationRequest
import android.companion.BluetoothDeviceFilter
import android.companion.BluetoothLeDeviceFilter
import android.companion.CompanionDeviceManager
import android.companion.DeviceId
import android.companion.ObservingDevicePresenceRequest
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.IntentSender
import android.os.OutcomeReceiver
import android.security.authenticationpolicy.AuthenticationPolicyManager
import android.security.authenticationpolicy.CrossDeviceAuthenticatedMessage
import android.security.authenticationpolicy.CrossDeviceAuthenticationException
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import java.nio.ByteBuffer
import java.util.UUID
import java.util.regex.Pattern

private const val TAG = "CrossDeviceAuthRepository"

/** A simplified representation of an associated device. */
data class DemoDevice(
    val associationId: Int,
    val displayName: String,
    val macAddress: String?
)

/**
 * This repository includes all the cross-device communication logic needed
 * to associate two devices and showcase the cross-device auth flow.
 *
 * This repository is used by both the Originator and Verifier devices.
 *
 * See the {@link DemoCompanionService} for more details.
 */
@Singleton
class CrossDeviceAuthRepository @Inject constructor(
    @ApplicationContext private val appContext: Context
) {
    private val bgScope = CoroutineScope(Dispatchers.IO)

    private val companionDeviceManager by lazy {
        appContext.getSystemService(CompanionDeviceManager::class.java)!!
    }
    private val authPolicyManager by lazy {
        appContext.getSystemService(AuthenticationPolicyManager::class.java)!!
    }
    private val bluetoothManager by lazy {
        appContext.getSystemService(BluetoothManager::class.java)!!
    }
    private val bluetoothAdapter by lazy { bluetoothManager?.adapter }

    private val _associations = MutableStateFlow<List<DemoDevice>>(emptyList())
    /** The list of associations when the associations change. */
    val associations: StateFlow<List<DemoDevice>> = _associations.asStateFlow()

    private val _uuidReceived = MutableSharedFlow<Pair<String, String>>()
    /** Emits a pair of UUID/MAC when a UUID is received from another device. */
    val uuidReceived: SharedFlow<Pair<String, String>> = _uuidReceived.asSharedFlow()

    private val _bondStateChanged = MutableSharedFlow<Pair<String, Int>>()
    /** Emits a pair of MAC/bond state when the bond state of a device changes. */
    val bondStateChanged: SharedFlow<Pair<String, Int>> = _bondStateChanged.asSharedFlow()

    private val _associationPendingFlow = MutableSharedFlow<IntentSender>(extraBufferCapacity = 1)
    /** Emits an IntentSender when a background association requires user confirmation. */
    val associationPendingFlow: SharedFlow<IntentSender> = _associationPendingFlow.asSharedFlow()

    private var serverSocket: BluetoothServerSocket? = null
    private var serverJob: Job? = null
    private var advertiseCallback: AdvertiseCallback? = null
    private var pollingJob: Job? = null

    private var _pendingUuidToSend: ByteArray? = null
    /** The UUID (token) that is being sent to the Recipient device. */
    var pendingUuidToSend: ByteArray?
        get() = _pendingUuidToSend
        set(value) {
            _pendingUuidToSend = value
        }

    private val uuidReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            if (intent.action == ACTION_UUID_RECEIVED) {
                val uuid = intent.getStringExtra("uuid") ?: ""
                val mac = intent.getStringExtra("mac") ?: ""
                bgScope.launch {
                    _uuidReceived.emit(uuid to mac)
                }
            }
        }
    }

    private val bondStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            if (BluetoothDevice.ACTION_BOND_STATE_CHANGED == intent.action) {
                val device = intent.getParcelableExtra(
                    BluetoothDevice.EXTRA_DEVICE,
                    BluetoothDevice::class.java,
                )
                val bondState = intent.getIntExtra(
                    BluetoothDevice.EXTRA_BOND_STATE,
                    BluetoothDevice.ERROR,
                )
                if (device != null) {
                    bgScope.launch {
                        _bondStateChanged.emit(device.address to bondState)
                    }
                }
            }
        }
    }

    /** Starts the components to enable cross-device communication. */
    fun start() {
        appContext.registerReceiver(
            uuidReceiver,
            IntentFilter(ACTION_UUID_RECEIVED),
            Context.RECEIVER_EXPORTED,
        )
        appContext.registerReceiver(
            bondStateReceiver,
            IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED),
            Context.RECEIVER_EXPORTED,
        )

        startServerSocket()
        startAssociationPolling()
        startBleAdvertising()

        companionDeviceManager.myAssociations.forEach { info ->
            startObservingPresence(info.id)
        }
    }

    /** Stops all cross-device communication. */
    fun stop() {
        try {
            appContext.unregisterReceiver(uuidReceiver)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to unregister UUID receiver", e)
        }
        try {
            appContext.unregisterReceiver(bondStateReceiver)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to unregister bond state receiver", e)
        }

        pollingJob?.cancel()
        stopServerSocket()

        val advertiser = bluetoothAdapter?.bluetoothLeAdvertiser
        if (advertiser != null && advertiseCallback != null) {
            try {
                advertiser.stopAdvertising(advertiseCallback)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to stop BLE advertising", e)
            }
        }
    }

    /** Returns the bond state of the given [mac] address. */
    fun getBondState(mac: String): Int {
        if (mac.isEmpty()) return BluetoothDevice.BOND_NONE
        return bluetoothAdapter?.getRemoteDevice(mac.uppercase())?.bondState ?: BluetoothDevice.BOND_NONE
    }

    /**
     * Initiates pairing with the given [macAddress] and returns true if the
     * pairing process was initiated successfully.
     */
    fun initiatePairing(macAddress: String): Boolean {
        if (macAddress.isEmpty()) return false
        val device = bluetoothAdapter?.getRemoteDevice(macAddress.uppercase()) ?: return false
        return device.createBond(BluetoothDevice.TRANSPORT_LE)
    }

    /**
     * Initiates the association process and returns an [IntentSender] to
     * start CDM's association activity.
     */
    suspend fun associate(): IntentSender = suspendCancellableCoroutine { continuation ->
        val assocRequest = AssociationRequest.Builder()
            .setDisplayName("Cross Device Auth Demo")
            .addDeviceFilter(
                BluetoothDeviceFilter.Builder()
                    .setNamePattern(DEVICE_NAME_PATTERN)
                    .build()
            )
            .setRemoteAiAgentSupported(true)
            .build()

        companionDeviceManager.associate(
            assocRequest,
            { it.run() },
            object : CompanionDeviceManager.Callback() {
                override fun onAssociationPending(intentSender: IntentSender) {
                    if (continuation.isActive) {
                        continuation.resume(intentSender)
                    }
                }

                override fun onFailure(error: CharSequence?) {
                    if (continuation.isActive) {
                        continuation.resumeWithException(
                            Exception(error?.toString() ?: "Association failed")
                        )
                    } else {
                        Log.e(TAG, "Association failed after pending: $error")
                    }
                }

                override fun onAssociationCreated(associationInfo: AssociationInfo) {
                    Log.i(TAG, "Association created: ${associationInfo.id}")

                    try {
                        val newDeviceId = associationInfo.asCustomDeviceId()
                        companionDeviceManager.setDeviceId(
                            associationInfo.id,
                            newDeviceId,
                        )
                        Log.i(TAG, "Bound DeviceId: $newDeviceId")
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to bind DeviceId", e)
                    }

                    startObservingPresence(associationInfo.id)

                    _associations.value = companionDeviceManager
                        .allAssociationsAsDemoDevices()
                }
        })
    }

    private fun autoAssociateIfNeeded(device: BluetoothDevice) {
        val identityDevice = bluetoothAdapter?.bondedDevices
                ?.firstOrNull { it.name == device.name } ?: device
        val targetAddress = identityDevice.address

        val associations = companionDeviceManager.allAssociations
        val alreadyAssociated = associations.any {
            val customId = it.deviceId?.customId
            customId == targetAddress || it.deviceMacAddress?.toString()?.uppercase() == targetAddress.uppercase()
        }

        if (alreadyAssociated) {
            Log.i(TAG, "Device $targetAddress is already associated")
            return
        }

        Log.i(TAG, "Starting background association for $targetAddress...")

        val assocRequest = AssociationRequest.Builder()
            .setDisplayName(identityDevice.name ?: "Cross Device Companion")
            .addDeviceFilter(
                BluetoothDeviceFilter.Builder()
                    .setAddress(targetAddress)
                    .build()
            )
            .setRemoteAiAgentSupported(true)
            .build()

        companionDeviceManager.associate(
            assocRequest,
            { it.run() },
            object : CompanionDeviceManager.Callback() {
                override fun onAssociationCreated(associationInfo: AssociationInfo) {
                    Log.i(TAG, "Auto-association created for $targetAddress")

                    try {
                        val deviceId = DeviceId.Builder().setCustomId(targetAddress).build()
                        companionDeviceManager.setDeviceId(
                            associationInfo.id,
                            deviceId,
                        )
                        Log.i(TAG, "Bound DeviceId in background: $targetAddress")
                    } catch (e: Exception) {
                        Log.e(TAG, "Failed to bind DeviceId in background", e)
                    }

                    startObservingPresence(associationInfo.id)
                }

                override fun onAssociationPending(intentSender: IntentSender) {
                    Log.i(TAG, "Background association pending. Emitting IntentSender...")
                    _associationPendingFlow.tryEmit(intentSender)
                }
                override fun onFailure(error: CharSequence?) {
                    Log.e(TAG, "Failed background association: $error")
                }
            }
        )
    }

    /** Disassociates the given [associationId] from the device. */
    fun disassociate(associationId: Int) {
        companionDeviceManager.disassociate(associationId)

        _associations.value = companionDeviceManager
            .allAssociationsAsDemoDevices()
    }

    /**
     * Creates a cross-device authentication request for the given
     * [associationId] and returns the request as a [ByteArray] token.
     */
    suspend fun createCrossDeviceAuthenticationRequest(associationId: Int): ByteArray =
        suspendCancellableCoroutine { continuation ->
            val assoc = companionDeviceManager.allAssociations
                .firstOrNull { it.id == associationId }
            val deviceId = assoc?.deviceId ?: throw IllegalArgumentException("No association found for id: $associationId")

            authPolicyManager.createCrossDeviceAuthenticationRequest(
                deviceId,
                appContext.packageName,
                { it.run() },
                object : OutcomeReceiver<ByteArray, CrossDeviceAuthenticationException> {
                    override fun onResult(result: ByteArray) {
                        if (continuation.isActive) {
                            continuation.resume(result)
                        }
                    }

                    override fun onError(error: CrossDeviceAuthenticationException) {
                        if (continuation.isActive) {
                            continuation.resumeWithException(error)
                        }
                    }
                }
            )
        }

    /**
     * Parses a cross-device authentication request from the given [tokenBytes]
     * and returns the parsed [CrossDeviceAuthenticatedMessage].
     */
    suspend fun parseCrossDeviceAuthenticationRequest(tokenBytes: ByteArray): CrossDeviceAuthenticatedMessage =
        suspendCancellableCoroutine { continuation ->
            authPolicyManager.parseCrossDeviceAuthenticationRequest(
                tokenBytes,
                appContext.packageName,
                { it.run() },
                object : OutcomeReceiver<CrossDeviceAuthenticatedMessage, CrossDeviceAuthenticationException> {
                    override fun onResult(result: CrossDeviceAuthenticatedMessage) {
                        if (continuation.isActive) {
                            continuation.resume(result)
                        }
                    }

                    override fun onError(error: CrossDeviceAuthenticationException) {
                        if (continuation.isActive) {
                            continuation.resumeWithException(error)
                        }
                    }
                }
            )
        }

    private fun startServerSocket() {
        if (serverJob != null) {
            Log.w(TAG, "Server socket already running")
            return
        }

        serverJob = bgScope.launch {
            try {
                val (name, uuid) = SPP_RECORD
                serverSocket = bluetoothAdapter?.listenUsingRfcommWithServiceRecord(name, uuid)
                if (serverSocket == null) {
                    Log.e(TAG, "Failed to open Server Socket: serverSocket is null")
                    return@launch
                }

                Log.i(TAG, "Server Socket opened, listening...")

                while (isActive) {
                    val socket = serverSocket?.accept()
                    if (socket != null) {
                        Log.i(TAG, "Incoming connection accepted")
                        bgScope.launch {
                            handleIncomingConnection(socket)
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Exception in ServerSocket loop", e)
            }
        }
    }

    private suspend fun handleIncomingConnection(socket: BluetoothSocket) {
        val remoteDevice = socket.remoteDevice
        Log.i(TAG, "Handling socket from ${remoteDevice.address}")

        autoAssociateIfNeeded(remoteDevice)

        val uuidBytes = pendingUuidToSend
        if (uuidBytes == null) {
            Log.i(TAG, "No pending UUID to send (bootstrap connection). Closing socket for ${remoteDevice.address}")
            socket.closeQuietly()
            return
        }

        val assoc = companionDeviceManager.allAssociations.firstOrNull {
            it.deviceMacAddress?.toString()?.uppercase() == remoteDevice.address.uppercase()
        }

        if (assoc == null) {
            Log.e(TAG, "No association found for remote device ${remoteDevice.address}")
            socket.closeQuietly()
            return
        }

        Log.i(TAG, "We are Originator. Sending UUID and attaching transport for assoc=${assoc.id}")
        try {
            socket.outputStream.write(uuidBytes)
            socket.outputStream.flush()

            companionDeviceManager.attachSystemDataTransport(
                assoc.id,
                socket.inputStream,
                socket.outputStream,
            )
            Log.i(TAG, "Attached transport on Originator side successfully")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to setup transport on Originator", e)
            socket.closeQuietly()
        } finally {
            pendingUuidToSend = null
        }
    }

    private fun stopServerSocket() {
        serverJob?.cancel()
        serverJob = null
        try {
            serverSocket?.close()
            serverSocket = null
            Log.i(TAG, "Server Socket closed")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to close server socket", e)
        }
    }

    private fun startBleAdvertising() {
        val advertiser = bluetoothAdapter?.bluetoothLeAdvertiser
        if (advertiser != null && bluetoothAdapter?.isEnabled == true) {
            try {
                advertiser.startAdvertising(
                    AdvertiseSettings.Builder()
                        .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
                        .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_HIGH)
                        .setConnectable(true)
                        .build(),
                    AdvertiseData.Builder()
                        .setIncludeDeviceName(true)
                        .build(),
                    object : AdvertiseCallback() {
                        override fun onStartSuccess(settingsInEffect: AdvertiseSettings?) {
                            Log.i(TAG, "Started BLE advertising successfully")
                        }
                        override fun onStartFailure(errorCode: Int) {
                            Log.e(TAG, "Failed to start BLE advertising: $errorCode")
                        }
                    }
                )
            } catch (e: Exception) {
                Log.e(TAG, "Exception starting advertising", e)
            }
        }
    }

    private fun startAssociationPolling() {
        pollingJob = bgScope.launch {
            while (isActive) {
                _associations.value = companionDeviceManager
                    .allAssociationsAsDemoDevices()
                delay(1_500)
            }
        }
    }

    private fun startObservingPresence(associationId: Int) {
        try {
            val request = ObservingDevicePresenceRequest.Builder()
                .setAssociationId(associationId)
                .build()
            companionDeviceManager.startObservingDevicePresence(request)
            Log.i(TAG, "Started observing presence for associationId: $associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start observing presence for associationId: $associationId", e)
        }
    }

    companion object {
        /**
         * Broadcast action to indicate that a UUID has been received from another device.
         * The intent will contain two extra:
         * - "uuid": The UUID that was received.
         * - "mac": The MAC address of the device that sent the UUID.
         */
        const val ACTION_UUID_RECEIVED = "com.android.development.apps.crossdeviceauth.UUID_RECEIVED"

        private val SPP_RECORD =
            "CrossDeviceAuthTransport" to
            UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")
        private val DEVICE_NAME_PATTERN = Pattern.compile("(?i).*cross.*")
    }
}

private fun CompanionDeviceManager.allAssociationsAsDemoDevices(): List<DemoDevice> =
    allAssociations.map { info ->
        val assocId = info.id
        val displayName = info.displayName?.toString() ?: "Unknown Device"
        val macAddress = info.deviceMacAddress?.toString()

        val deviceId = info.deviceId ?: run {
            Log.e(TAG, "Association $assocId is missing DeviceId!")
            throw IllegalStateException("Association $assocId has no DeviceId")
        }

        DemoDevice(assocId, displayName, macAddress)
    }

private fun BluetoothSocket.closeQuietly() {
    try {
        close()
    } catch (e: Exception) {
        Log.e(TAG, "Failed to close socket", e)
    }
}

private fun AssociationInfo.asCustomDeviceId(): DeviceId {
    val customId = "cross-device-demo-${this.id}"
    return DeviceId.Builder().setCustomId(customId).build()
}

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
import android.companion.ActionResult
import android.companion.ActionRequest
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
import android.security.authenticationpolicy.CrossDeviceAuthenticationSourceDeviceInfo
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
import kotlinx.coroutines.withContext
import kotlinx.coroutines.CancellableContinuation
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import java.io.IOException
import java.nio.ByteBuffer
import java.util.UUID
import java.util.function.BiConsumer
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
    @ApplicationContext private val appContext: Context,
    private val masqueradeRepository: MasqueradeRepository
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

    private val repoPrefs by lazy {
        appContext.getSharedPreferences("auth_repo_prefs", Context.MODE_PRIVATE)
    }

    /** The role of the app (i.e. sender vs verifier of requests). */
    enum class AppRole {
        /** The app is the originator of requests. */
        ORIGINATOR,
        /** The app is the verifier of requests. */
        RECIPIENT
    }

    /** The role of the app (i.e. sender vs verifier of requests). */
    var role: AppRole
        get() {
            val roleStr = repoPrefs.getString(
                "app_role", AppRole.ORIGINATOR.name
            ) ?: AppRole.ORIGINATOR.name
            val resolvedRole = try {
                AppRole.valueOf(roleStr)
            } catch (e: Exception) {
                AppRole.ORIGINATOR
            }
            return resolvedRole
        }
        set(value) {
            repoPrefs.edit().putString("app_role", value.name).apply()
        }

    private val _uuidReceived = MutableSharedFlow<Pair<String, String>>()
    /** Emits a pair of UUID/MAC when a UUID is received from another device. */
    val uuidReceived: SharedFlow<Pair<String, String>> = _uuidReceived.asSharedFlow()

    private val _isTransportActive = MutableStateFlow(false)
    /** Emits whether the system data transport is active. */
    val isTransportActive: StateFlow<Boolean> = _isTransportActive.asStateFlow()



    private val _bondStateChanged = MutableSharedFlow<Pair<String, Int>>()
    /** Emits a pair of MAC/bond state when the bond state of a device changes. */
    val bondStateChanged: SharedFlow<Pair<String, Int>> = _bondStateChanged.asSharedFlow()

    private val _associationPendingFlow = MutableSharedFlow<IntentSender>(extraBufferCapacity = 1)
    /** Emits an IntentSender when a background association requires user confirmation. */
    val associationPendingFlow: SharedFlow<IntentSender> = _associationPendingFlow.asSharedFlow()

    private var appServerSocket: BluetoothServerSocket? = null
    private var systemServerSocket: BluetoothServerSocket? = null
    private var appServerJob: Job? = null
    private var systemServerJob: Job? = null
    private var advertiseCallback: AdvertiseCallback? = null
    private var pollingJob: Job? = null

    /** The app socket (for sending UUIDs). */
    var activeAppSocket: BluetoothSocket? = null
    /** The system socket (for sending auth requests via AuthenticationPolicyManager). */
    private var _activeSystemSocket: BluetoothSocket? = null
    var activeSystemSocket: BluetoothSocket?
        get() = _activeSystemSocket
        set(value) {
            _activeSystemSocket = value
            _isTransportActive.value = value != null
        }

    /** Whether the current device is the initiator of requests. */
    var isInitiator = false
        private set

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

        startAppServerSocket()
        startSystemServerSocket()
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
        stopAppServerSocket()
        stopSystemServerSocket()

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
        val device = bluetoothAdapter?.getRemoteDevice(mac.uppercase())
            ?: return BluetoothDevice.BOND_NONE
        return device.bondState
    }

    /** Returns true if there are any bonded devices matching the name pattern. */
    fun hasBondedDevicesMatchingPattern(): Boolean {
        val bonded = bluetoothAdapter?.bondedDevices ?: return false
        return bonded.any {
            DEVICE_NAME_PATTERN.matcher(it.name ?: "").matches()
        }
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
            Runnable::run,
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
                        .myAssociationsAsDemoDevices()
                }
        })
    }

    private fun autoAssociateIfNeeded(device: BluetoothDevice) {
        val identityDevice = bluetoothAdapter?.bondedDevices
                ?.firstOrNull { it.name == device.name } ?: device
        val targetAddress = identityDevice.address

        val associations = companionDeviceManager.myAssociations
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
            Runnable::run,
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
            .myAssociationsAsDemoDevices()
    }

    /**
     * Creates a cross-device authentication request for the given
     * [associationId] and returns the request as a [ByteArray] token.
     */
    suspend fun createCrossDeviceAuthenticationRequest(associationId: Int): ByteArray =
        suspendCancellableCoroutine { continuation ->
            isInitiator = true
            val assoc = companionDeviceManager.myAssociations
                .firstOrNull { it.id == associationId }
            if (assoc == null) {
                isInitiator = false
                throw IllegalArgumentException("No association found for id: $associationId")
            }

            val config = masqueradeRepository.getMasqueradeConfig()
            if (config.isEnabled) {
                val uuid = UUID.randomUUID()
                val deviceProps = CrossDeviceAuthenticationSourceDeviceInfo.Builder(uuid)
                    .setPackageName(config.packageName.ifEmpty { appContext.packageName })
                    .setWasCallingPackageInForeground(config.isPackageInForeground)
                    .setDeviceSecure(config.isDeviceSecure)
                    .setDeviceLocked(config.isDeviceLocked)
                    .setDeviceWatch(config.deviceType == DeviceType.WATCH)
                    .setDevicePc(config.deviceType == DeviceType.PC)
                    .setDeviceAutomotive(config.deviceType == DeviceType.AUTOMOTIVE)
                    .setDeviceXrPeripheral(config.deviceType == DeviceType.XR)
                    .setCurrentSignatures(getAppSignatures(appContext))
                    .build()

                val testDeviceId = DeviceId.Builder()
                    .setCustomId(associationId.toString())
                    .build()

                try {
                    authPolicyManager.createTestCrossDeviceAuthenticationRequest(
                        deviceProps,
                        testDeviceId,
                        true,
                        Runnable::run,
                        object : OutcomeReceiver<ByteArray, CrossDeviceAuthenticationException> {
                            override fun onResult(result: ByteArray) {
                                sendTokenAndResume(assoc, result, continuation)
                            }

                            override fun onError(error: CrossDeviceAuthenticationException) {
                                isInitiator = false
                                if (continuation.isActive) {
                                    continuation.resumeWithException(error)
                                }
                            }
                        }
                    )
                } catch (e: SecurityException) {
                    Log.e(TAG, "SecurityException calling createTestCrossDeviceAuthenticationRequest: maybe missing TEST_BIOMETRIC permission?", e)

                    isInitiator = false
                    if (continuation.isActive) {
                        continuation.resumeWithException(e)
                    }
                }
            } else {
                val deviceId = assoc.deviceId ?: throw IllegalStateException("Association has no DeviceId")
                authPolicyManager.createCrossDeviceAuthenticationRequest(
                    deviceId,
                    appContext.packageName,
                    Runnable::run,
                    object : OutcomeReceiver<ByteArray, CrossDeviceAuthenticationException> {
                        override fun onResult(result: ByteArray) {
                            sendTokenAndResume(assoc, result, continuation)
                        }

                        override fun onError(error: CrossDeviceAuthenticationException) {
                            isInitiator = false
                            if (continuation.isActive) {
                                continuation.resumeWithException(error)
                            }
                        }
                    }
                )
            }
        }

    private fun getAppSignatures(context: Context): List<android.content.pm.Signature> {
        return try {
            val packageInfo = context.packageManager.getPackageInfo(
                context.packageName,
                android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES
            )
            packageInfo.signingInfo?.apkContentsSigners?.toList() ?: emptyList()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get app signatures", e)
            emptyList()
        }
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
                Runnable::run,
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

    private fun sendTokenAndResume(
        assoc: AssociationInfo,
        token: ByteArray,
        continuation: CancellableContinuation<ByteArray>
    ) {
        val mac = assoc.deviceMacAddress?.toString()
        if (mac == null) {
            Log.e(TAG, "No MAC address for association ${assoc.id}")

            if (continuation.isActive) {
                continuation.resumeWithException(IllegalStateException("No MAC address for association"))
            }
            return
        }

        bgScope.launch {
            try {
                val appSocket = ensureAppChannelConnected(mac)
                sendUuidOverAppChannel(appSocket, token)
                if (continuation.isActive) {
                    continuation.resume(token)
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to send UUID over app channel", e)

                if (continuation.isActive) {
                    continuation.resumeWithException(e)
                }
            }
        }
    }

    private suspend fun ensureAppChannelConnected(macAddress: String): BluetoothSocket {
        val currentSocket = activeAppSocket
        if (currentSocket != null &&
            currentSocket.isConnected &&
            currentSocket.remoteDevice.address.uppercase() == macAddress.uppercase()
        ) {
            return currentSocket
        }

        Log.i(TAG, "Connecting app channel to $macAddress...")
        activeAppSocket?.closeQuietly()
        activeAppSocket = null

        val device = bluetoothAdapter?.getRemoteDevice(macAddress.uppercase())
            ?: throw IllegalStateException("Failed to get remote device for $macAddress")

        val socket = device.createRfcommSocketToServiceRecord(APP_CHANNEL_RECORD.second)
        withContext(Dispatchers.IO) {
            socket.connect()
        }
        Log.i(TAG, "App channel connected to $macAddress successfully")
        activeAppSocket = socket

        return socket
    }

    private suspend fun sendUuidOverAppChannel(socket: BluetoothSocket, uuidBytes: ByteArray) {
        withContext(Dispatchers.IO) {
            Log.i(TAG, "Sending UUID over app channel: ${uuidBytes.size} bytes")

            socket.outputStream.write(uuidBytes)
            socket.outputStream.flush()
        }
    }

    private fun startAppServerSocket() {
        if (appServerJob != null) {
            Log.w(TAG, "App socket already running")
            return
        }

        appServerJob = bgScope.launch {
            try {
                val (name, uuid) = APP_CHANNEL_RECORD
                appServerSocket = bluetoothAdapter?.listenUsingRfcommWithServiceRecord(name, uuid)
                if (appServerSocket == null) {
                    Log.e(TAG, "Failed to open app socket: appServerSocket is null")
                    return@launch
                }

                Log.i(TAG, "App socket opened, listening...")

                while (isActive) {
                    val socket = appServerSocket?.accept()
                    if (socket != null) {
                        Log.i(TAG, "Incoming app connection accepted")
                        bgScope.launch {
                            handleIncomingAppConnection(socket)
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Exception in app server socket loop", e)
            }
        }
    }

    private fun startSystemServerSocket() {
        if (systemServerJob != null) {
            Log.w(TAG, "System socket already running")
            return
        }

        systemServerJob = bgScope.launch {
            try {
                val (name, uuid) = DemoCompanionService.SYSTEM_CHANNEL_RECORD
                systemServerSocket = bluetoothAdapter?.listenUsingRfcommWithServiceRecord(name, uuid)
                if (systemServerSocket == null) {
                    Log.e(TAG, "Failed to open server socket: systemServerSocket is null")
                    return@launch
                }

                Log.i(TAG, "System socket opened, listening...")

                while (isActive) {
                    val socket = systemServerSocket?.accept()
                    if (socket != null) {
                        Log.i(TAG, "Incoming system connection accepted")
                        bgScope.launch {
                            handleIncomingSystemConnection(socket)
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e(TAG, "Exception in server socket loop", e)
            }
        }
    }

    private fun stopAppServerSocket() {
        appServerJob?.cancel()
        appServerJob = null
        activeAppSocket?.closeQuietly()
        activeAppSocket = null

        try {
            appServerSocket?.close()
            appServerSocket = null

            Log.i(TAG, "App Server Socket closed")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to close app socket", e)
        }
    }

    private fun stopSystemServerSocket() {
        systemServerJob?.cancel()
        systemServerJob = null
        activeSystemSocket?.closeQuietly()
        activeSystemSocket = null

        try {
            systemServerSocket?.close()
            systemServerSocket = null

            Log.i(TAG, "System socket closed")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to close system socket", e)
        }
    }

    private suspend fun CoroutineScope.handleIncomingAppConnection(socket: BluetoothSocket) {
        val remoteDevice = socket.remoteDevice
        Log.i(TAG, "Handling App socket from ${remoteDevice.address}")

        autoAssociateIfNeeded(remoteDevice)

        activeAppSocket = socket
        try {
            val inputStream = socket.inputStream
            while (isActive) {
                Log.i(TAG, "Waiting for UUID on app socket...")
                val uuidStr = readUuidFromSocket(socket)
                Log.i(TAG, "Received UUID over app socket: $uuidStr")
                _uuidReceived.emit(uuidStr to remoteDevice.address)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Exception in app socket read loop (socket closed?)", e)

            activeAppSocket?.closeQuietly()
            activeAppSocket = null
        }
    }

    private suspend fun handleIncomingSystemConnection(socket: BluetoothSocket) {
        val remoteDevice = socket.remoteDevice
        Log.i(TAG, "Handling system socket from ${remoteDevice.address}")

        val assoc = companionDeviceManager.myAssociations.firstOrNull {
            it.deviceMacAddress?.toString()?.uppercase() == remoteDevice.address.uppercase()
        }

        if (assoc == null) {
            Log.e(TAG, "No association found for remote device ${remoteDevice.address} on system channel")
            socket.closeQuietly()
            return
        }

        try {
            Log.i(TAG, "Attaching transport for assoc=${assoc.id}")

            companionDeviceManager.attachSystemDataTransport(
                assoc.id,
                socket.inputStream,
                socket.outputStream,
            )
            Log.i(TAG, "Attached transport successfully")
            activeSystemSocket = socket
        } catch (e: Exception) {
            Log.e(TAG, "Failed to setup transport", e)

            socket.closeQuietly()
            activeSystemSocket = null
        }
    }

    private fun readUuidFromSocket(socket: BluetoothSocket): String {
        val buffer = ByteArray(16)
        var bytesRead = 0
        val inputStream = socket.inputStream
        while (bytesRead < 16) {
            val read = inputStream.read(buffer, bytesRead, 16 - bytesRead)
            if (read == -1) {
                throw IOException("Socket closed while reading UUID")
            }
            bytesRead += read
        }
        val uuidBuffer = ByteBuffer.wrap(buffer)
        return UUID(uuidBuffer.long, uuidBuffer.long).toString()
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
                    .myAssociationsAsDemoDevices()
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

    /** Disconnects the system data transport for the given [associationId]. */
    fun disconnectTransport(associationId: Int) {
        Log.i(TAG, "disconnectTransport: assoc=$associationId")

        try {
            companionDeviceManager.detachSystemDataTransport(associationId)
            Log.i(TAG, "Detached system data transport successfully")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to detach system data transport", e)
        }
        try {
            companionDeviceManager.notifyActionResult(
                associationId,
                ActionResult.Builder(
                    ActionRequest.REQUEST_TRANSPORT,
                    ActionResult.RESULT_DEACTIVATED
                ).build()
            )
            Log.i(TAG, "Notified RESULT_DEACTIVATED for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to notify RESULT_DEACTIVATED for assoc=$associationId", e)
        }

        activeSystemSocket?.closeQuietly()
        activeSystemSocket = null
        activeAppSocket?.closeQuietly()
        activeAppSocket = null
        isInitiator = false
    }

    /** Disconnects all system data transports. */
    fun disconnectAll() {
        Log.i(TAG, "disconnectAll")

        companionDeviceManager.myAssociations.forEach { assoc ->
            try {
                companionDeviceManager.detachSystemDataTransport(assoc.id)
                Log.i(TAG, "Detached system data transport successfully for assoc=${assoc.id} in disconnectAll")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to detach system data transport for assoc=${assoc.id} in disconnectAll", e)
            }
            try {
                companionDeviceManager.notifyActionResult(
                    assoc.id,
                    ActionResult.Builder(
                        ActionRequest.REQUEST_TRANSPORT,
                        ActionResult.RESULT_DEACTIVATED,
                    ).build(),
                )
                Log.i(TAG, "Notified RESULT_DEACTIVATED for assoc=${assoc.id} in disconnectAll")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to notify RESULT_DEACTIVATED for assoc=${assoc.id} in disconnectAll", e)
            }
        }

        activeSystemSocket?.closeQuietly()
        activeSystemSocket = null
        activeAppSocket?.closeQuietly()
        activeAppSocket = null
        isInitiator = false
    }

    companion object {
        /**
         * Broadcast action to indicate that a UUID has been received from another device.
         * The intent will contain two extra:
         * - "uuid": The UUID that was received.
         * - "mac": The MAC address of the device that sent the UUID.
         */
        const val ACTION_UUID_RECEIVED = "com.android.development.apps.crossdeviceauth.UUID_RECEIVED"
        const val ACTION_DISCONNECT_TRANSPORT = "com.android.development.apps.crossdeviceauth.DISCONNECT_TRANSPORT"

        private val APP_CHANNEL_RECORD =
            "CrossDeviceAuthApp" to
            UUID.fromString("9cf8d3e0-1c25-4b1f-937a-e4905d6dbf81")

        private val DEVICE_NAME_PATTERN = Pattern.compile("(?i).*cross.*")
    }
}

private fun CompanionDeviceManager.myAssociationsAsDemoDevices(): List<DemoDevice> =
    myAssociations.map { info ->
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

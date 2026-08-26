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

import android.app.ActivityManager
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.companion.ActionRequest
import android.companion.ActionResult
import android.companion.AssociationInfo
import android.companion.CompanionDeviceManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.pm.PackageManager.PackageInfoFlags
import android.os.UserHandle
import android.os.UserManager
import android.util.Log
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.FilterInputStream
import java.io.FilterOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Repository responsible for managing Bluetooth socket transports for CompanionDeviceManager.
 *
 * This repository is a low-level helper class separate from [CompanionRepository]:
 * - **[CompanionRepository]**: Manages high-level CDM association state, metadata (i.e. [android.companion.DeviceId]),
 *   & association creation/removal flows.
 * - **[CompanionTransportRepository]**: Encapsulates the low-level physical transport management and coordinating
 *   system data transport attachment and detachment with the [SimpleCompanionService].
 */
@Singleton
class CompanionTransportRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val bluetoothAdapter: BluetoothAdapter,
) {
    private val TAG = "CompanionTransportRepo"

    companion object {
        val SYSTEM_TRANSPORT_UUID: UUID = CompanionConstants.SYSTEM_TRANSPORT_UUID

        /** Magic 4-byte header ("CDMT") sent by connecting client during RFCOMM handshake. */
        private const val HANDSHAKE_MAGIC_CLIENT: Int = 0x43444D54

        /** Magic 4-byte header ("CDMA") sent by server to acknowledge RFCOMM handshake. */
        private const val HANDSHAKE_MAGIC_SERVER: Int = 0x43444D41

        const val PACKAGE_AGENT_SOURCE = CompanionConstants.PACKAGE_AGENT_SOURCE
        const val PACKAGE_AGENT_TARGET = CompanionConstants.PACKAGE_AGENT_TARGET
    }

    private val _agentRole = MutableStateFlow(ICompanionStatusService.ROLE_UNKNOWN)
    /** The role of the agent app bound to the companion service from [ICompanionStatusService]. */
    val agentRole: StateFlow<Int> = _agentRole.asStateFlow()

    private val executor = Executors.newSingleThreadExecutor()
    private var serverThread: ServerThread? = null
    private val activeTransports = mutableMapOf<Int, BluetoothSocket>()
    private val connectingMacs = ConcurrentHashMap.newKeySet<String>()

    /** Returns CDM associations for the current user context. */
    fun getMyAssociations(): List<AssociationInfo> {
        val cdm = context.getSystemService(CompanionDeviceManager::class.java)
        return cdm?.myAssociations ?: emptyList()
    }

    /**
     * Checks if this process's user is the active foreground user or belongs to the
     * active user's profile group (required by the Bluetooth stack to open/bind sockets).
     */
    fun isUserActive(): Boolean {
        val currentUserId = runCatching { ActivityManager.getCurrentUser() }
            .getOrDefault(context.userId)
        if (currentUserId == context.userId) return true
        val userManager = context.getSystemService(UserManager::class.java) ?: return false
        return runCatching {
            userManager.userProfiles.any { it.identifier == currentUserId }
        }.getOrDefault(false)
    }

    /** Returns all CDM associations across all user profiles on this device. */
    fun getAllAssociationsAcrossUsers(): List<AssociationInfo> {
        val result = mutableListOf<AssociationInfo>()
        val userManager = context.getSystemService(UserManager::class.java)
        val users = userManager?.userProfiles ?: listOf(context.user)
        for (u in users) {
            try {
                val userContext = if (u.identifier == context.userId) context else {
                    context.createContextAsUser(u, 0)
                }
                val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
                val list = cdm?.myAssociations ?: emptyList()
                result.addAll(list)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to get associations for user ${u.identifier}: ${e.message}")
            }
        }
        return result
    }

    /** Sets the agent role from [ICompanionStatusService]. */
    fun setAgentRole(role: Int) {
        _agentRole.value = role
        if (role == ICompanionStatusService.ROLE_INITIATOR) {
            executor.execute {
                val associations = getMyAssociations()
                Log.i(
                    TAG,
                    "setAgentRole INITIATOR: ensuring transports connected for " +
                        "${associations.size} associations (user ${context.userId})",
                )
                val distinctAssociations = associations
                    .filter { !it.deviceMacAddress?.toString().isNullOrEmpty() }
                    .distinctBy { it.deviceMacAddress!!.toString().uppercase() }

                for (assoc in distinctAssociations) {
                    val mac = assoc.deviceMacAddress?.toString()
                    if (!mac.isNullOrEmpty()) {
                        connectToDevice(mac, assoc.id)
                    }
                }
            }
        }
    }

    /**
     * Returns the effective agent role for this device, prioritizing explicit AIDL binding
     * or falling back to inspecting installed demo agent packages.
     */
    fun getEffectiveAgentRole(): Int {
        val explicitRole = _agentRole.value
        if (explicitRole != ICompanionStatusService.ROLE_UNKNOWN) {
            return explicitRole
        }

        val pm = context.packageManager
        val hasSource = runCatching {
            pm.getPackageInfo(PACKAGE_AGENT_SOURCE, PackageInfoFlags.of(PackageManager.MATCH_ANY_USER.toLong()))
        }.isSuccess
        val hasTarget = runCatching {
            pm.getPackageInfo(PACKAGE_AGENT_TARGET, PackageInfoFlags.of(PackageManager.MATCH_ANY_USER.toLong()))
        }.isSuccess

        if (hasSource && hasTarget) {
            Log.wtf(
                TAG,
                "Both SendingAgentAppDemo ($PACKAGE_AGENT_SOURCE) and ReceivingAgentAppDemo ($PACKAGE_AGENT_TARGET) " +
                    "are installed on the same device! Device role is ambiguous.",
            )
            return ICompanionStatusService.ROLE_UNKNOWN
        }

        return when {
            hasSource -> ICompanionStatusService.ROLE_INITIATOR
            hasTarget -> ICompanionStatusService.ROLE_RESPONDER
            else -> ICompanionStatusService.ROLE_UNKNOWN
        }
    }

    /**
     * Starts the RFCOMM server socket listener thread to accept incoming connections from remote companions.
     */
    fun startServer() {
        executor.execute {
            if (serverThread == null || !serverThread!!.isAlive) {
                serverThread = ServerThread().also { it.start() }
            }
        }
    }

    /**
     * Stops the RFCOMM server socket listener thread.
     */
    fun stopServer() {
        executor.execute {
            serverThread?.cancel()
            serverThread = null
        }
    }

    /**
     * Ensures that a transport connection is established and attached to CDM for the given [associationId].
     */
    fun ensureTransportConnected(
        associationId: Int,
        macAddress: String,
        onResult: (Boolean) -> Unit,
    ) {
        executor.execute {
            val existingSocket = activeTransports[associationId]
            if (existingSocket != null && existingSocket.isConnected) {
                Log.i(TAG, "Transport already active and connected for assoc=$associationId")
                onResult(true)
                return@execute
            }

            val role = getEffectiveAgentRole()
            if (role == ICompanionStatusService.ROLE_RESPONDER) {
                Log.i(
                    TAG,
                    "Role is RESPONDER; awaiting incoming connection for assoc=$associationId instead of connecting outbound",
                )
                onResult(activeTransports.containsKey(associationId))
                return@execute
            }

            Log.i(
                TAG,
                "Ensuring transport connected (effectiveRole=$role) for assoc=$associationId to MAC=$macAddress",
            )
            connectToDevice(macAddress, associationId)
            val success = activeTransports.containsKey(associationId)
            onResult(success)
        }
    }

    /**
     * Handles action requests dispatched by CDM to the companion service.
     */
    fun handleActionRequest(associationInfo: AssociationInfo, request: ActionRequest) {
        Log.i(
            TAG,
            "handleActionRequest: assoc=${associationInfo.id}, user=${associationInfo.userId}, " +
                "action=${request.action}, op=${request.operation}",
        )

        executor.execute {
            if (request.action == ActionRequest.REQUEST_TRANSPORT) {
                if (request.operation == ActionRequest.OP_ACTIVATE) {
                    if (!isUserActive()) {
                        Log.w(
                            TAG,
                            "User ${context.userId} is non-active " +
                                "(foreground=${ActivityManager.getCurrentUser()}). " +
                                "Ignoring OP_ACTIVATE for assoc=${associationInfo.id}",
                        )
                        notifyActionResult(
                            associationInfo.id,
                            ActionRequest.REQUEST_TRANSPORT,
                            ActionResult.RESULT_FAILED_TO_ACTIVATE,
                        )
                        return@execute
                    }

                    if (associationInfo.userId != context.userId) {
                        Log.w(
                            TAG,
                            "Assoc ${associationInfo.id} belongs to user " +
                                "${associationInfo.userId}, but current service is user " +
                                "${context.userId}. Skipping.",
                        )
                        return@execute
                    }

                    val role = getEffectiveAgentRole()
                    Log.i(
                        TAG,
                        "handleActionRequest OP_ACTIVATE: effectiveAgentRole=$role " +
                            "(user ${context.userId})",
                    )
                    val macAddress = associationInfo.deviceMacAddress?.toString()
                    val existingSocket = activeTransports[associationInfo.id]
                    if (existingSocket != null && existingSocket.isConnected) {
                        Log.i(
                            TAG,
                            "handleActionRequest OP_ACTIVATE: transport already active for " +
                                "assoc=${associationInfo.id}, notifying ACTIVATED",
                        )
                        notifyActionResult(
                            associationInfo.id,
                            ActionRequest.REQUEST_TRANSPORT,
                            ActionResult.RESULT_ACTIVATED,
                        )
                    } else if (role == ICompanionStatusService.ROLE_INITIATOR ||
                        role == ICompanionStatusService.ROLE_UNKNOWN
                    ) {
                        val currentForegroundUser = ActivityManager.getCurrentUser()
                        if (context.userId != currentForegroundUser &&
                            _agentRole.value == ICompanionStatusService.ROLE_UNKNOWN
                        ) {
                            Log.i(
                                TAG,
                                "Background profile (user ${context.userId}) without active " +
                                    "bound agent. Skipping proactive connect for " +
                                    "assoc=${associationInfo.id}",
                            )
                            notifyActionResult(
                                associationInfo.id,
                                ActionRequest.REQUEST_TRANSPORT,
                                ActionResult.RESULT_FAILED_TO_ACTIVATE,
                            )
                            return@execute
                        }

                        if (!macAddress.isNullOrEmpty()) {
                            connectToDevice(macAddress, associationInfo.id)
                        } else {
                            Log.e(TAG, "handleActionRequest OP_ACTIVATE: deviceMacAddress is null")
                            notifyActionResult(
                                associationInfo.id,
                                ActionRequest.REQUEST_TRANSPORT,
                                ActionResult.RESULT_FAILED_TO_ACTIVATE,
                            )
                        }
                    } else {
                        Log.i(
                            TAG,
                            "Role is RESPONDER ($role); relying on ServerThread listener",
                        )
                    }
                } else if (request.operation == ActionRequest.OP_DEACTIVATE) {
                    Log.i(
                        TAG,
                        "handleActionRequest OP_DEACTIVATE for assoc=${associationInfo.id} " +
                            "(ignoring to keep transport alive for trust pairing / agent ops)",
                    )
                }
            }
        }
    }

    /**
     * Connects an outbound socket to the remote device and attaches the system transport.
     */
    private fun connectToDevice(macAddress: String, associationId: Int) {
        if (!isUserActive()) {
            Log.w(TAG, "Cannot connectToDevice: user ${context.userId} is not active")
            notifyActionResult(
                associationId,
                ActionRequest.REQUEST_TRANSPORT,
                ActionResult.RESULT_FAILED_TO_ACTIVATE,
            )
            return
        }

        val existingSocket = activeTransports[associationId]
        if (existingSocket != null && existingSocket.isConnected) {
            Log.i(TAG, "Transport already active for assoc=$associationId")
            notifyActionResult(
                associationId,
                ActionRequest.REQUEST_TRANSPORT,
                ActionResult.RESULT_ACTIVATED,
            )
            return
        }

        val normalizedMac = macAddress.uppercase()
        if (!connectingMacs.add(normalizedMac)) {
            Log.i(
                TAG,
                "Connection already in progress to $normalizedMac, skipping " +
                    "duplicate attempt for assoc=$associationId",
            )
            return
        }

        // Close any other active transport in this process connected to this same MAC address
        // to avoid RFCOMM socket collisions on the remote device's Bluetooth server
        for ((otherAssocId, otherSocket) in activeTransports.toList()) {
            if (otherAssocId != associationId &&
                otherSocket.remoteDevice.address.equals(macAddress, ignoreCase = true)
            ) {
                Log.i(
                    TAG,
                    "Closing previous transport for assoc=$otherAssocId before " +
                        "connecting assoc=$associationId",
                )
                detachTransportInternal(otherAssocId)
            }
        }

        try {
            val device = bluetoothAdapter.getRemoteDevice(normalizedMac)
            if (device == null) {
                Log.e(TAG, "Device not found for MAC: $macAddress")
                notifyActionResult(
                    associationId,
                    ActionRequest.REQUEST_TRANSPORT,
                    ActionResult.RESULT_FAILED_TO_ACTIVATE,
                )
                return
            }

            val targetUserId = context.userId
            val transportUuid = CompanionConstants.getTransportUuidForUser(targetUserId)

            Log.i(
                TAG,
                "Connecting secure socket to ${device.address} for " +
                    "assoc=$associationId (userId=$targetUserId, uuid=$transportUuid)",
            )
            var socket: BluetoothSocket? = null
            var lastException: Exception? = null
            val maxAttempts = 5
            for (attempt in 1..maxAttempts) {
                try {
                    val s = device.createRfcommSocketToServiceRecord(transportUuid)
                    s.connect()
                    socket = s
                    break
                } catch (e: Exception) {
                    lastException = e
                    Log.w(
                        TAG,
                        "Connection attempt $attempt/$maxAttempts to ${device.address} for assoc=$associationId failed: ${e.message}",
                    )
                    if (attempt < maxAttempts) {
                        try {
                            Thread.sleep(500)
                        } catch (ie: InterruptedException) {
                            break
                        }
                    }
                }
            }

            if (socket == null) {
                throw lastException ?: IOException("Failed to connect to ${device.address} after $maxAttempts attempts")
            }

            // Perform handshake exchange to negotiate association mapping
            val outStream = DataOutputStream(socket.outputStream)
            outStream.writeInt(HANDSHAKE_MAGIC_CLIENT)
            outStream.writeInt(targetUserId)
            outStream.flush()

            val inStream = DataInputStream(socket.inputStream)
            val respMagic = inStream.readInt()
            val remoteAssocId = inStream.readInt()
            Log.i(
                TAG,
                "Handshake completed with remote device: respMagic=$respMagic, " +
                    "remoteAssocId=$remoteAssocId for local assoc=$associationId",
            )

            Log.i(TAG, "Connected successfully to ${device.address} for assoc=$associationId")
            attachTransport(socket, associationId)
        } catch (e: Exception) {
            Log.e(
                TAG,
                "Failed to connect to remote device $macAddress for assoc=$associationId",
                e,
            )
            notifyActionResult(
                associationId,
                ActionRequest.REQUEST_TRANSPORT,
                ActionResult.RESULT_FAILED_TO_ACTIVATE,
            )
        } finally {
            connectingMacs.remove(normalizedMac)
        }
    }

    private fun notifyActionResult(associationId: Int, action: Int, resultCode: Int) {
        try {
            val allAssocs = getAllAssociationsAcrossUsers()
            val assoc = allAssocs.find { it.id == associationId }
            val userId = assoc?.userId ?: context.userId
            val userContext = context.createContextAsUser(UserHandle.of(userId), 0)
            val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
            cdm?.notifyActionResult(associationId, ActionResult.Builder(action, resultCode).build())
            Log.i(TAG, "notifyActionResult: assoc=$associationId, action=$action, result=$resultCode (userId=$userId)")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to notifyActionResult for assoc=$associationId", e)
        }
    }

    /**
     * Attaches the given [BluetoothSocket] as a system data transport to CDM.
     */
    private fun attachTransport(socket: BluetoothSocket, associationId: Int) {
        val existingSocket = activeTransports[associationId]
        if (existingSocket != null && existingSocket.isConnected) {
            Log.i(TAG, "Transport already active for assoc=$associationId, closing duplicate socket")
            try {
                socket.close()
            } catch (ce: Exception) {}
            return
        }

        Log.i(TAG, "Attaching transport for assoc=$associationId")
        try {
            val onStreamClosed: (Throwable?) -> Unit = { error ->
                if (error != null) {
                    Log.w(TAG, "Stream error for assoc=$associationId", error)
                } else {
                    Log.i(TAG, "Stream closed for assoc=$associationId")
                }
                executor.execute { detachTransportInternal(associationId) }
            }

            val monitoredInput = MonitoredInputStream(socket.inputStream, onStreamClosed)
            val monitoredOutput = MonitoredOutputStream(socket.outputStream, onStreamClosed)

            val allAssocs = getAllAssociationsAcrossUsers()
            val assoc = allAssocs.find { it.id == associationId }
            val userId = assoc?.userId ?: context.userId
            val userContext = context.createContextAsUser(UserHandle.of(userId), 0)
            val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
                ?: throw IllegalStateException("CompanionDeviceManager not available for userId=$userId")

            Log.i(TAG, "Attaching system data transport via CDM for assoc=$associationId (userId=$userId)")
            cdm.attachSystemDataTransport(associationId, monitoredInput, monitoredOutput)

            activeTransports[associationId] = socket
            notifyActionResult(associationId, ActionRequest.REQUEST_TRANSPORT, ActionResult.RESULT_ACTIVATED)

            Log.i(TAG, "Transport attached successfully for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to attach system data transport for assoc=$associationId", e)
            notifyActionResult(associationId, ActionRequest.REQUEST_TRANSPORT, ActionResult.RESULT_FAILED_TO_ACTIVATE)

            try {
                socket.close()
            } catch (ce: Exception) {}
        }
    }

    /**
     * Detaches the transport for the given [associationId] from CDM and closes the underlying socket.
     */
    fun detachTransport(associationId: Int) {
        executor.execute {
            detachTransportInternal(associationId)
        }
    }

    private fun detachTransportInternal(associationId: Int) {
        Log.i(TAG, "Detaching transport for assoc=$associationId")
        val socket = activeTransports.remove(associationId)
        try {
            socket?.close()
        } catch (e: Exception) {}

        try {
            val allAssocs = getAllAssociationsAcrossUsers()
            val assoc = allAssocs.find { it.id == associationId }
            val userId = assoc?.userId ?: context.userId
            val userContext = context.createContextAsUser(UserHandle.of(userId), 0)
            val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
            if (cdm != null) {
                Log.i(TAG, "Detaching system data transport via CDM for assoc=$associationId (userId=$userId)")
                cdm.detachSystemDataTransport(associationId)
            }

            notifyActionResult(associationId, ActionRequest.REQUEST_TRANSPORT, ActionResult.RESULT_DEACTIVATED)
            notifyActionResult(associationId, ActionRequest.REQUEST_TRANSPORT, ActionResult.RESULT_FAILED_TO_ACTIVATE)

            Log.i(TAG, "Transport detached successfully for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to detach transport for assoc=$associationId", e)
        }
    }

    /**
     * Detaches all active transports and closes all underlying sockets.
     */
    fun detachAllTransports() {
        executor.execute {
            for (assocId in activeTransports.keys.toList()) {
                detachTransportInternal(assocId)
            }
        }
    }

    /**
     * Called when a companion device disappears from CDM presence monitoring.
     */
    fun onDeviceDisappeared(associationInfo: AssociationInfo) {
        Log.i(TAG, "onDeviceDisappeared: assoc=${associationInfo.id}")
        val socket = activeTransports[associationInfo.id]
        if (socket == null || !socket.isConnected) {
            detachTransport(associationInfo.id)
        } else {
            Log.i(TAG, "onDeviceDisappeared: socket for assoc=${associationInfo.id} is still connected, keeping active")
        }
    }

    private fun handleIncomingConnection(socket: BluetoothSocket) {
        try {
            val inStream = DataInputStream(socket.inputStream)
            val magic = inStream.readInt()
            if (magic != HANDSHAKE_MAGIC_CLIENT) {
                Log.w(TAG, "Incoming socket did not match handshake magic ($magic), closing socket")
                try { socket.close() } catch (ce: Exception) {}
                return
            }
            val remoteUserId = inStream.readInt()
            val remoteMac = socket.remoteDevice.address

            val allAssocs = getAllAssociationsAcrossUsers()
            if (allAssocs.isEmpty()) {
                Log.e(TAG, "No associations found across users, closing incoming socket")
                try { socket.close() } catch (ce: Exception) {}
                return
            }

            val myAssocs = getMyAssociations()
            val matchedAssoc = myAssocs.find {
                it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
            } ?: allAssocs.find {
                it.userId == context.userId &&
                    it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
            } ?: allAssocs.find {
                it.userId == remoteUserId &&
                    it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
            } ?: allAssocs.find {
                it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
            } ?: allAssocs.first()

            // If there is an existing transport for this association, cleanly replace it
            val existingSocket = activeTransports[matchedAssoc.id]
            if (existingSocket != null) {
                Log.i(
                    TAG,
                    "Replacing previous transport for assoc=${matchedAssoc.id} " +
                        "with new incoming socket",
                )
                detachTransportInternal(matchedAssoc.id)
            }

            val outStream = DataOutputStream(socket.outputStream)
            outStream.writeInt(HANDSHAKE_MAGIC_SERVER)
            outStream.writeInt(matchedAssoc.id)
            outStream.flush()

            Log.i(
                TAG,
                "Incoming socket matched assoc=${matchedAssoc.id} " +
                    "(user ${matchedAssoc.userId}) from remoteMac=$remoteMac",
            )
            attachTransport(socket, matchedAssoc.id)
        } catch (e: Exception) {
            Log.e(TAG, "Error negotiating incoming socket handshake", e)
            try { socket.close() } catch (ce: Exception) {}
        }
    }

    private inner class ServerThread : Thread("CompanionTransportRepo-ServerThread") {
        private val isRunning = AtomicBoolean(true)
        private var serverSocket: BluetoothServerSocket? = null

        override fun run() {
            Log.i(TAG, "ServerThread started for user ${context.userId}")

            while (isRunning.get()) {
                if (!isUserActive()) {
                    try {
                        serverSocket?.close()
                    } catch (ce: Exception) {}
                    serverSocket = null

                    try {
                        sleep(2_000)
                    } catch (ie: InterruptedException) {}
                    continue
                }

                try {
                    if (serverSocket == null) {
                        val myUuid = CompanionConstants.getTransportUuidForUser(context.userId)
                        serverSocket =
                            bluetoothAdapter.listenUsingRfcommWithServiceRecord(
                                "SimpleCompanionSystemTransport_${context.userId}",
                                myUuid,
                            )
                        Log.i(
                            TAG,
                            "Server socket listening on $myUuid " +
                                "(user ${context.userId})",
                        )
                    }
                    val socket = serverSocket?.accept()
                    if (socket != null) {
                        Log.i(
                            TAG,
                            "Incoming connection accepted from ${socket.remoteDevice.address} " +
                                "(user ${context.userId})",
                        )

                        executor.execute { handleIncomingConnection(socket) }
                    }
                } catch (se: SecurityException) {
                    if (isRunning.get()) {
                        Log.w(
                            TAG,
                            "ServerThread security exception (user ${context.userId} non-active): " +
                                "${se.message}. Backing off...",
                        )
                        try {
                            serverSocket?.close()
                        } catch (ce: Exception) {}
                        serverSocket = null

                        try {
                            sleep(5_000)
                        } catch (ie: InterruptedException) {}
                    }
                } catch (e: Exception) {
                    if (isRunning.get()) {
                        Log.w(TAG, "Socket accept error", e)

                        try {
                            serverSocket?.close()
                        } catch (ce: Exception) {}
                        serverSocket = null

                        try {
                            sleep(1_000)
                        } catch (ie: InterruptedException) {}
                    }
                }
            }

            try {
                serverSocket?.close()
            } catch (ce: Exception) {}
            serverSocket = null

            Log.i(TAG, "ServerThread stopped for user ${context.userId}")
        }

        fun cancel() {
            isRunning.set(false)

            try {
                serverSocket?.close()
            } catch (e: Exception) {}
        }
    }
}

private class MonitoredInputStream(
    inStream: InputStream,
    private val onStreamClosed: (Throwable?) -> Unit,
) : FilterInputStream(inStream) {
    private val isClosed = AtomicBoolean(false)

    private fun notifyClosed(error: Throwable? = null) {
        if (isClosed.compareAndSet(false, true)) {
            onStreamClosed(error)
        }
    }

    override fun read(): Int {
        return try {
            super.read().also { if (it == -1) notifyClosed() }
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun read(b: ByteArray, off: Int, len: Int): Int {
        return try {
            super.read(b, off, len).also { if (it == -1) notifyClosed() }
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun read(b: ByteArray): Int {
        return try {
            super.read(b).also { if (it == -1) notifyClosed() }
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun close() {
        notifyClosed()
        super.close()
    }
}

private class MonitoredOutputStream(
    outStream: OutputStream,
    private val onStreamClosed: (Throwable?) -> Unit,
) : FilterOutputStream(outStream) {
    private val isClosed = AtomicBoolean(false)

    private fun notifyClosed(error: Throwable? = null) {
        if (isClosed.compareAndSet(false, true)) {
            onStreamClosed(error)
        }
    }

    override fun write(b: Int) {
        try {
            super.write(b)
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun write(b: ByteArray, off: Int, len: Int) {
        try {
            super.write(b, off, len)
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun write(b: ByteArray) {
        try {
            super.write(b)
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun close() {
        notifyClosed()
        super.close()
    }
}

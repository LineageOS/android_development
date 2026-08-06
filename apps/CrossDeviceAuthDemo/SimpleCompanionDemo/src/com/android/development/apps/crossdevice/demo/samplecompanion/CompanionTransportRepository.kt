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

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.companion.ActionRequest
import android.companion.AssociationInfo
import android.companion.CompanionDeviceManager
import android.content.Context
import android.util.Log
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.FilterInputStream
import java.io.FilterOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.UUID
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
    private val companionDeviceManager: CompanionDeviceManager,
) {
    private val TAG = "CompanionTransportRepo"

    companion object {
        val SYSTEM_TRANSPORT_UUID: UUID =
            UUID.fromString("6a4f9a06-a67b-4861-a1e6-42d76f08147d")

        private const val PACKAGE_AGENT_SOURCE =
            "com.android.development.apps.crossdevice.demo.agentsource"
        private const val PACKAGE_AGENT_TARGET =
            "com.android.development.apps.crossdevice.demo.agenttarget"
    }

    private val _agentRole = MutableStateFlow(ICompanionStatusService.ROLE_UNKNOWN)
    /** The role of the agent app bound to the companion service from [ICompanionStatusService]. */
    val agentRole: StateFlow<Int> = _agentRole.asStateFlow()

    private val executor = Executors.newSingleThreadExecutor()
    private var serverThread: ServerThread? = null
    private val activeTransports = mutableMapOf<Int, BluetoothSocket>()

    private var onAttachTransportDelegate: ((Int, InputStream, OutputStream) -> Unit)? = null
    private var onDetachTransportDelegate: ((Int) -> Unit)? = null

    /** Sets the agent role from [ICompanionStatusService]. */
    fun setAgentRole(role: Int) {
        _agentRole.value = role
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
        val hasSource = runCatching { pm.getPackageInfo(PACKAGE_AGENT_SOURCE, 0) }.isSuccess
        val hasTarget = runCatching { pm.getPackageInfo(PACKAGE_AGENT_TARGET, 0) }.isSuccess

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
     * Registers delegates from the active [SimpleCompanionService] to perform system data transport
     * attachment and detachment with CDM.
     */
    fun registerTransportAttachmentDelegate(
        onAttach: (Int, InputStream, OutputStream) -> Unit,
        onDetach: (Int) -> Unit,
    ) {
        executor.execute {
            onAttachTransportDelegate = onAttach
            onDetachTransportDelegate = onDetach
        }
    }

    /**
     * Unregisters the delegates when [SimpleCompanionService] is destroyed.
     */
    fun unregisterTransportAttachmentDelegate() {
        executor.execute {
            onAttachTransportDelegate = null
            onDetachTransportDelegate = null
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
            "handleActionRequest: assoc=${associationInfo.id}, action=${request.action}, op=${request.operation}",
        )

        executor.execute {
            if (request.action == ActionRequest.REQUEST_TRANSPORT) {
                if (request.operation == ActionRequest.OP_ACTIVATE) {
                    val role = getEffectiveAgentRole()
                    Log.i(TAG, "handleActionRequest OP_ACTIVATE: effectiveAgentRole=$role")
                    if (role == ICompanionStatusService.ROLE_INITIATOR) {
                        val macAddress = associationInfo.deviceMacAddress?.toString()
                        if (!macAddress.isNullOrEmpty()) {
                            connectToDevice(macAddress, associationInfo.id)
                        }
                    } else {
                        Log.i(
                            TAG,
                            "Role is RESPONDER or UNKNOWN ($role); relying on ServerThread listener",
                        )
                    }
                } else if (request.operation == ActionRequest.OP_DEACTIVATE) {
                    Log.i(
                        TAG,
                        "handleActionRequest OP_DEACTIVATE for assoc=${associationInfo.id} (ignoring to keep transport alive for trust pairing / agent ops)",
                    )
                }
            }
        }
    }

    /**
     * Connects an outbound socket to the remote device and attaches the system transport.
     */
    private fun connectToDevice(macAddress: String, associationId: Int) {
        val existingSocket = activeTransports[associationId]
        if (existingSocket != null && existingSocket.isConnected) {
            Log.i(TAG, "Transport already active for assoc=$associationId")
            return
        }

        try {
            val device = bluetoothAdapter.getRemoteDevice(macAddress.uppercase())
            if (device == null) {
                Log.e(TAG, "Device not found for MAC: $macAddress")
                return
            }

            Log.i(TAG, "Connecting secure socket to ${device.address}")
            val socket = device.createRfcommSocketToServiceRecord(SYSTEM_TRANSPORT_UUID)
            socket.connect()

            Log.i(TAG, "Connected successfully to ${device.address}")
            attachTransport(socket, associationId)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to connect to remote device $macAddress: ${e.message}")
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

            onAttachTransportDelegate?.invoke(associationId, monitoredInput, monitoredOutput)
            activeTransports[associationId] = socket

            Log.i(TAG, "Transport attached successfully for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to attach system data transport for assoc=$associationId", e)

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
            onDetachTransportDelegate?.invoke(associationId)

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

        detachTransport(associationInfo.id)
    }

    private fun handleIncomingConnection(socket: BluetoothSocket) {
        val associations = companionDeviceManager.myAssociations ?: emptyList()
        if (associations.isEmpty()) {
            Log.e(TAG, "No associations found, closing incoming socket")

            try {
                socket.close()
            } catch (e: IOException) {}
            return
        }

        val remoteMac = socket.remoteDevice.address
        val associationInfo =
            associations.find {
                it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
            } ?: associations[0]

        val existingSocket = activeTransports[associationInfo.id]
        if (existingSocket != null && existingSocket.isConnected) {
            Log.i(
                TAG,
                "Transport already active and healthy for assoc=${associationInfo.id}; ignoring duplicate incoming socket from remoteMac=$remoteMac",
            )

            try {
                socket.close()
            } catch (e: IOException) {}
            return
        }

        Log.i(TAG, "Incoming socket matched assoc=${associationInfo.id} from remoteMac=$remoteMac")
        attachTransport(socket, associationInfo.id)
    }

    private inner class ServerThread : Thread("CompanionTransportRepo-ServerThread") {
        private val isRunning = AtomicBoolean(true)
        private var serverSocket: BluetoothServerSocket? = null

        override fun run() {
            Log.i(TAG, "ServerThread started")

            while (isRunning.get()) {
                try {
                    if (serverSocket == null) {
                        serverSocket =
                            bluetoothAdapter.listenUsingRfcommWithServiceRecord(
                                "SimpleCompanionSystemTransport",
                                SYSTEM_TRANSPORT_UUID,
                            )
                        Log.i(TAG, "Server socket listening on $SYSTEM_TRANSPORT_UUID")
                    }
                    val socket = serverSocket?.accept()
                    if (socket != null) {
                        Log.i(
                            TAG,
                            "Incoming connection accepted from ${socket.remoteDevice.address}",
                        )

                        executor.execute { handleIncomingConnection(socket) }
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

            Log.i(TAG, "ServerThread stopped")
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

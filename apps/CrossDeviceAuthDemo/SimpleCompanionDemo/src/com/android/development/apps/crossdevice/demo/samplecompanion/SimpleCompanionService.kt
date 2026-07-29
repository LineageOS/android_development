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
import android.companion.CompanionDeviceService
import android.util.Log
import dagger.hilt.android.AndroidEntryPoint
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
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * This class is an example of a companion application.
 *
 * It's main role is to establish a CDM association between two devices and the apps that they are
 * companions for (i.e. the SendingAgentApp and ReceivingAgentApp in this example).
 *
 * This companion app is also responsible for establishing and managing the system data transport
 * between the two devices by attaching/detaching transports when they are requested by CDM or the
 * underlying services, such as AuthenticationPolicyManager. This service also starts observing
 * device presence for all associations to ensure that the underlying services can receive device
 * presence updates.
 *
 * Real companion implementations must do all of those operations in order for
 * AuthenticationPolicyManager to function correctly across all connected devices.
 */
@AndroidEntryPoint(value = CompanionDeviceService::class)
class SimpleCompanionService : Hilt_SimpleCompanionService() {
    private val TAG = "SimpleCompanionService"

    @Inject lateinit var agentBoundRepository: AgentBoundRepository

    private val bluetoothAdapter: BluetoothAdapter? = BluetoothAdapter.getDefaultAdapter()
    private val SYSTEM_TRANSPORT_UUID = UUID.fromString("6a4f9a06-a67b-4861-a1e6-42d76f08147d")

    private lateinit var companionDeviceManager: CompanionDeviceManager

    private val executor = Executors.newSingleThreadExecutor()
    private val serviceScope = CoroutineScope(executor.asCoroutineDispatcher() + SupervisorJob())
    private var serverThread: ServerThread? = null
    private val activeTransports = ConcurrentHashMap.newKeySet<Int>()

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "SimpleCompanionService onCreate")

        companionDeviceManager = getSystemService(CompanionDeviceManager::class.java)

        val associations = companionDeviceManager.myAssociations ?: emptyList()
        if (associations.isEmpty()) {
            Log.w(TAG, "No companion associations configured for package")
        } else {
            for (assoc in associations) {
                if (assoc.deviceId == null) {
                    Log.e(TAG, "Association ${assoc.id} is missing DeviceId")
                }
            }
        }

        startServer()
        observeAllAssociations()

        serviceScope.launch {
            agentBoundRepository.isAgentBound.collect { bound ->
                Log.i(TAG, "Agent bound state change: $bound")
                onAgentAppBoundChanged(bound)
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        Log.i(TAG, "SimpleCompanionService onDestroy")
        serviceScope.cancel()

        stopServer()
        executor.shutdownNow()
    }

    private fun onAgentAppBoundChanged(bound: Boolean) {
        val associations =
            (companionDeviceManager.myAssociations ?: emptyList()).map { it.id }.toIntArray()
        if (associations.isEmpty()) return

        val op = if (bound) ActionRequest.OP_ACTIVATE else ActionRequest.OP_DEACTIVATE
        Log.i(TAG, "onAgentAppBoundChanged (bound=$bound): requesting ActionRequest op=$op")
        try {
            companionDeviceManager.requestAction(
                ActionRequest.Builder(ActionRequest.REQUEST_TRANSPORT, op).build(),
                TAG,
                associations,
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to requestAction op=$op", e)
        }
    }

    private fun startServer() {
        synchronized(this) {
            if (serverThread == null || !serverThread!!.isAlive) {
                serverThread = ServerThread().also { it.start() }
            }
        }
    }

    private fun stopServer() {
        synchronized(this) {
            serverThread?.cancel()
            serverThread = null
        }
    }

    private inner class ServerThread : Thread("SimpleCompanion-ServerThread") {
        @Volatile private var isRunning = true
        private var serverSocket: BluetoothServerSocket? = null

        override fun run() {
            Log.i(TAG, "ServerThread started")

            while (isRunning) {
                try {
                    if (serverSocket == null) {
                        serverSocket =
                            bluetoothAdapter?.listenUsingRfcommWithServiceRecord(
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
                    if (isRunning) {
                        Log.w(
                            TAG,
                            "Server socket accept error (retrying listen loop): ${e.message}",
                        )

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
            isRunning = false
            try {
                serverSocket?.close()
            } catch (e: Exception) {}
        }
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

        if (activeTransports.contains(associationInfo.id)) {
            Log.i(
                TAG,
                "Removing existing transport for assoc=${associationInfo.id} to accept new incoming socket from remoteMac=$remoteMac",
            )
            detachTransport(associationInfo.id)
        }

        Log.i(TAG, "Incoming socket matched assoc=${associationInfo.id} from remoteMac=$remoteMac")
        attachTransport(socket, associationInfo.id)
    }

    // Handle Action Requests from CDM
    override fun onActionRequested(associationInfo: AssociationInfo, request: ActionRequest) {
        Log.i(
            TAG,
            "onActionRequested: assoc=${associationInfo.id}, action=${request.action}, op=${request.operation}",
        )

        executor.execute {
            if (request.action == ActionRequest.REQUEST_TRANSPORT) {
                if (request.operation == ActionRequest.OP_ACTIVATE) {
                    val role = agentBoundRepository.agentRole.value
                    Log.i(TAG, "onActionRequested OP_ACTIVATE: agentRole=$role")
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
                    detachTransport(associationInfo.id)
                }
            }
        }
    }

    private fun connectToDevice(macAddress: String, associationId: Int) {
        if (activeTransports.contains(associationId)) {
            Log.i(TAG, "Transport already active for assoc=$associationId")
            return
        }

        try {
            val device = bluetoothAdapter?.getRemoteDevice(macAddress.uppercase())
            if (device == null) {
                Log.e(TAG, "Device not found for MAC: $macAddress")
                return
            }

            Log.i(TAG, "Connecting secure RFCOMM socket to ${device.address}")
            val socket = device.createRfcommSocketToServiceRecord(SYSTEM_TRANSPORT_UUID)
            socket.connect()
            Log.i(TAG, "Connected successfully to ${device.address}")
            attachTransport(socket, associationId)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to connect to remote device $macAddress: ${e.message}")
        }
    }

    private fun attachTransport(socket: BluetoothSocket, associationId: Int) {
        if (activeTransports.contains(associationId)) {
            Log.i(TAG, "Transport already active for assoc=$associationId, ignoring duplicate")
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
                executor.execute { detachTransport(associationId) }
            }

            val monitoredInput = MonitoredInputStream(socket.inputStream, onStreamClosed)
            val monitoredOutput = MonitoredOutputStream(socket.outputStream, onStreamClosed)

            attachSystemDataTransport(associationId, monitoredInput, monitoredOutput)
            activeTransports.add(associationId)
            Log.i(TAG, "Transport attached successfully for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to attach system data transport for assoc=$associationId", e)
            try {
                socket.close()
            } catch (ce: Exception) {}
        }
    }

    private fun detachTransport(associationId: Int) {
        Log.i(TAG, "Detaching transport for assoc=$associationId")
        activeTransports.remove(associationId)
        try {
            detachSystemDataTransport(associationId)
            Log.i(TAG, "Transport detached successfully for assoc=$associationId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to detach transport for assoc=$associationId", e)
        }
    }

    private fun observeAllAssociations() {
        val associations = companionDeviceManager.myAssociations ?: emptyList()
        Log.i(TAG, "observeAllAssociations count: ${associations.size}")

        for (assoc in associations) {
            val macAddress = assoc.deviceMacAddress?.toString()
            if (!macAddress.isNullOrEmpty()) {
                try {
                    companionDeviceManager.startObservingDevicePresence(macAddress)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed startObservingDevicePresence for $macAddress", e)
                }
            }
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
            out.write(b, off, len)
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        }
    }

    override fun close() {
        try {
            super.close()
        } catch (e: IOException) {
            notifyClosed(e)
            throw e
        } finally {
            notifyClosed()
        }
    }
}

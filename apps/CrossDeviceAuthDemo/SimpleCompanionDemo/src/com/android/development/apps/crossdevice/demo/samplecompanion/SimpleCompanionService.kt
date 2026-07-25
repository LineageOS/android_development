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

import android.companion.ActionRequest
import android.companion.AssociationInfo
import android.companion.CompanionDeviceManager
import android.companion.CompanionDeviceService
import android.companion.DeviceId
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.content.Intent
import android.util.Log
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors

/** Privileged CompanionDeviceService managing system data transport over Bluetooth RFCOMM. */
class SimpleCompanionService : CompanionDeviceService() {
    private val TAG = "SimpleCompanionService"

    private val bluetoothAdapter: BluetoothAdapter? = BluetoothAdapter.getDefaultAdapter()
    private val SYSTEM_TRANSPORT_UUID = UUID.fromString("6a4f9a06-a67b-4861-a1e6-42d76f08147d")

    private val executor = Executors.newSingleThreadExecutor()
    private var serverThread: ServerThread? = null
    private lateinit var companionDeviceManager: CompanionDeviceManager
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
                    Log.w(TAG, "Association ${assoc.id} is missing DeviceId")
                }
            }
        }

        startServer()
        observeAllAssociations()
    }

    override fun onDestroy() {
        super.onDestroy()
        Log.i(TAG, "SimpleCompanionService onDestroy")
        stopServer()
        executor.shutdownNow()
    }

    // --- Server Loop (Continuous RFCOMM listener that never terminates on transient errors) ---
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
        @Volatile
        private var isRunning = true
        private var serverSocket: BluetoothServerSocket? = null

        override fun run() {
            Log.i(TAG, "ServerThread started")
            while (isRunning) {
                try {
                    if (serverSocket == null) {
                        serverSocket = bluetoothAdapter?.listenUsingRfcommWithServiceRecord(
                            "SimpleCompanionSystemTransport", SYSTEM_TRANSPORT_UUID
                        )
                        Log.i(TAG, "Server socket listening on $SYSTEM_TRANSPORT_UUID")
                    }
                    val socket = serverSocket?.accept()
                    if (socket != null) {
                        Log.i(TAG, "Incoming connection accepted from ${socket.remoteDevice.address}")
                        Thread { handleIncomingConnection(socket) }.start()
                    }
                } catch (e: Exception) {
                    if (isRunning) {
                        Log.w(TAG, "Server socket accept error (retrying listen loop): ${e.message}")
                        try { serverSocket?.close() } catch (ce: Exception) {}
                        serverSocket = null
                        try { sleep(1000) } catch (ie: InterruptedException) {}
                    }
                }
            }
            Log.i(TAG, "ServerThread stopped")
        }

        fun cancel() {
            isRunning = false
            try { serverSocket?.close() } catch (e: Exception) {}
        }
    }

    private fun handleIncomingConnection(socket: BluetoothSocket) {
        val associations = companionDeviceManager.myAssociations ?: emptyList()
        if (associations.isEmpty()) {
            Log.e(TAG, "No associations found, closing incoming socket")
            try { socket.close() } catch (e: IOException) {}
            return
        }
        val remoteMac = socket.remoteDevice.address
        val associationInfo = associations.find {
            it.deviceMacAddress?.toString().equals(remoteMac, ignoreCase = true)
        } ?: associations[0]

        if (activeTransports.contains(associationInfo.id)) {
            Log.i(TAG, "Transport already active for assoc=${associationInfo.id}, ignoring duplicate incoming socket")
            return
        }

        Log.i(TAG, "Incoming socket matched assoc=${associationInfo.id} from remoteMac=$remoteMac")
        attachTransport(socket, associationInfo.id)
    }

    // --- Action Requests from CDM ---
    override fun onActionRequested(associationInfo: AssociationInfo, request: ActionRequest) {
        Log.i(TAG, "onActionRequested: assoc=${associationInfo.id}, action=${request.action}, op=${request.operation}")
        executor.execute {
            if (request.action == ActionRequest.REQUEST_TRANSPORT) {
                if (request.operation == ActionRequest.OP_ACTIVATE) {
                    val macAddress = associationInfo.deviceMacAddress?.toString()
                    if (!macAddress.isNullOrEmpty()) {
                        connectToDevice(macAddress, associationInfo.id)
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
            Log.w(TAG, "Failed to connect to remote device $macAddress: ${e.message}")
        }
    }

    private fun attachTransport(socket: BluetoothSocket, associationId: Int) {
        synchronized(this) {
            if (activeTransports.contains(associationId)) {
                Log.i(TAG, "Transport already active for assoc=$associationId, ignoring duplicate socket")
                return
            }
            Log.i(TAG, "Attaching transport for assoc=$associationId")
            try {
                attachSystemDataTransport(associationId, socket.inputStream, socket.outputStream)
                activeTransports.add(associationId)
                Log.i(TAG, "Transport attached successfully for assoc=$associationId")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to attach system data transport for assoc=$associationId", e)
            }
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
                    // Necessary for CDM system server (CDMAgentMonitor) to detect device presence,
                    // emit EVENT_BT_CONNECTED events, and populate AgentSession for payload verification.
                    companionDeviceManager.startObservingDevicePresence(macAddress)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed startObservingDevicePresence for $macAddress", e)
                }
            }
        }
    }
}

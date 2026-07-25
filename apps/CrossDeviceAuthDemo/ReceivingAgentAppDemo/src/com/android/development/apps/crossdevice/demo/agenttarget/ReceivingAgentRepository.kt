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

package com.android.development.apps.crossdevice.demo.agenttarget

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothServerSocket
import android.bluetooth.BluetoothSocket
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedService
import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedServiceCallback
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.IOException
import java.nio.ByteBuffer
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

private const val TAG = "ReceivingAgentRepository"
private val APP_TRANSPORT_UUID = UUID.fromString("7b5f9a06-a67b-4861-a1e6-42d76f08147d")

/** Repository managing ProtectedService IPC, Bluetooth RFCOMM server, and token verification. */
@Singleton
class ReceivingAgentRepository @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val bluetoothAdapter: BluetoothAdapter? = BluetoothAdapter.getDefaultAdapter()
    private var serverThread: ServerThread? = null

    private var protectedService: IProtectedService? = null
    private val _isProtectedServiceBound = MutableStateFlow(false)
    val isProtectedServiceBound: StateFlow<Boolean> = _isProtectedServiceBound.asStateFlow()

    private val _bluetoothToken = MutableStateFlow<String?>(null)
    val bluetoothToken: StateFlow<String?> = _bluetoothToken.asStateFlow()

    private val _bluetoothStatus = MutableStateFlow("Listening for Bluetooth token...")
    val bluetoothStatus: StateFlow<String> = _bluetoothStatus.asStateFlow()

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            protectedService = IProtectedService.Stub.asInterface(service)
            _isProtectedServiceBound.value = true
            Log.i(TAG, "Bound to ProtectedService")
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            protectedService = null
            _isProtectedServiceBound.value = false
            Log.i(TAG, "Unbound from ProtectedService")
        }
    }

    init {
        bindProtectedService()
        startBluetoothServer()
    }

    fun bindProtectedService() {
        val intent = Intent().apply {
            component = ComponentName(
                "com.android.development.apps.crossdevice.demo.protectedservice",
                "com.android.development.apps.crossdevice.demo.protectedservice.ProtectedService"
            )
        }
        try {
            val success = context.bindService(intent, connection, Context.BIND_AUTO_CREATE)
            Log.i(TAG, "bindService result: $success")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to bind to ProtectedService", e)
        }
    }

    fun startBluetoothServer() {
        if (serverThread == null) {
            serverThread = ServerThread()
            serverThread?.start()
        }
    }

    fun stopBluetoothServer() {
        serverThread?.cancel()
        serverThread = null
    }

    fun verifyToken(tokenStr: String, callback: (Boolean, String?) -> Unit) {
        val uuid = try {
            UUID.fromString(tokenStr)
        } catch (e: Exception) {
            callback(false, "Invalid UUID format")
            return
        }

        val tokenBytes = uuidToBytes(uuid)

        if (protectedService == null) {
            callback(false, "ProtectedService not bound")
            return
        }

        attemptVerification(tokenBytes, attemptsRemaining = 6, callback = callback)
    }

    private fun attemptVerification(
        tokenBytes: ByteArray,
        attemptsRemaining: Int,
        callback: (Boolean, String?) -> Unit
    ) {
        try {
            protectedService!!.useProtectedService(
                tokenBytes,
                object : IProtectedServiceCallback.Stub() {
                    override fun onVerificationResult(success: Boolean, errorMsg: String?) {
                        if (success || attemptsRemaining <= 1) {
                            callback(success, errorMsg)
                        } else {
                            Log.i(TAG, "Verification payload not cached yet, retrying in 500ms (attempts left: ${attemptsRemaining - 1})")
                            Handler(Looper.getMainLooper()).postDelayed({
                                attemptVerification(tokenBytes, attemptsRemaining - 1, callback)
                            }, 500)
                        }
                    }
                }
            )
        } catch (e: Exception) {
            Log.e(TAG, "Remote call failed", e)
            callback(false, e.message ?: "Remote call failed")
        }
    }

    private inner class ServerThread : Thread() {
        private var serverSocket: BluetoothServerSocket? = null

        init {
            try {
                serverSocket = bluetoothAdapter?.listenUsingRfcommWithServiceRecord(
                    "ReceivingAgentAppAppChannel", APP_TRANSPORT_UUID
                )
            } catch (e: IOException) {
                Log.e(TAG, "Socket's listen() method failed", e)
            }
        }

        override fun run() {
            var shouldLoop = true
            while (shouldLoop) {
                val socket: BluetoothSocket? = try {
                    serverSocket?.accept()
                } catch (e: IOException) {
                    Log.e(TAG, "Socket's accept() method failed", e)
                    shouldLoop = false
                    null
                }
                socket?.also {
                    Log.i(TAG, "Incoming connection accepted from ${it.remoteDevice.address}")
                    handleIncomingConnection(it)
                }
            }
        }

        fun cancel() {
            try {
                serverSocket?.close()
            } catch (e: IOException) {
                Log.e(TAG, "Could not close the connect socket", e)
            }
        }
    }

    private fun handleIncomingConnection(socket: BluetoothSocket) {
        Thread {
            try {
                val buffer = ByteArray(16) // UUID is 16 bytes
                val bytesRead = socket.inputStream.read(buffer)
                if (bytesRead == 16) {
                    val uuid = bytesToUuid(buffer)
                    Log.i(TAG, "Received UUID over BT: $uuid")
                    _bluetoothToken.value = uuid.toString()
                    _bluetoothStatus.value = "Token received via Bluetooth"
                } else {
                    Log.e(TAG, "Invalid bytes read: $bytesRead")
                }
            } catch (e: IOException) {
                Log.e(TAG, "Error reading from socket", e)
            } finally {
                try { socket.close() } catch (e: IOException) {}
            }
        }.start()
    }

    private fun bytesToUuid(bytes: ByteArray): UUID {
        val byteBuffer = ByteBuffer.wrap(bytes)
        return UUID(byteBuffer.long, byteBuffer.long)
    }

    private fun uuidToBytes(uuid: UUID): ByteArray {
        val byteBuffer = ByteBuffer.allocate(16)
        byteBuffer.putLong(uuid.mostSignificantBits)
        byteBuffer.putLong(uuid.leastSignificantBits)
        return byteBuffer.array()
    }
}

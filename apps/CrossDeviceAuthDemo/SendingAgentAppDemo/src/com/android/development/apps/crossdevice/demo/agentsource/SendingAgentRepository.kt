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

package com.android.development.apps.crossdevice.demo.agentsource

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothSocket
import android.companion.AssociationInfo
import android.companion.DeviceId
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.graphics.Bitmap
import android.graphics.Color
import android.os.IBinder
import android.os.OutcomeReceiver
import android.security.authenticationpolicy.AuthenticationPolicyManager
import android.security.authenticationpolicy.CrossDeviceAuthenticationException
import android.util.Log
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedService
import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedServiceRequestCallback
import com.android.development.apps.crossdevice.demo.samplecompanion.ICompanionStatusService
import com.google.zxing.BarcodeFormat
import com.google.zxing.qrcode.QRCodeWriter
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.IOException
import java.nio.ByteBuffer
import java.util.UUID
import java.util.concurrent.Executor
import javax.inject.Inject
import javax.inject.Singleton

private const val TAG = "SendingAgentRepository"
private val APP_TRANSPORT_UUID = UUID.fromString("7b5f9a06-a67b-4861-a1e6-42d76f08147d")

/** Repository encapsulating AuthenticationPolicyManager requests, IPC services, and Bluetooth transport. */
@Singleton
class SendingAgentRepository @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val authPolicyManager: AuthenticationPolicyManager? by lazy {
        context.getSystemService(AuthenticationPolicyManager::class.java)
    }

    private val bluetoothAdapter: BluetoothAdapter? = BluetoothAdapter.getDefaultAdapter()

    private var protectedService: IProtectedService? = null
    private val _isProtectedServiceBound = MutableStateFlow(false)
    val isProtectedServiceBound: StateFlow<Boolean> = _isProtectedServiceBound.asStateFlow()

    private var companionStatusService: ICompanionStatusService? = null
    private var isCompanionBound = false

    private val _associations = MutableStateFlow<List<AssociationInfo>>(emptyList())
    val associations: StateFlow<List<AssociationInfo>> = _associations.asStateFlow()

    private val protectedConnection = object : ServiceConnection {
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

    private val companionConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            companionStatusService = ICompanionStatusService.Stub.asInterface(service)
            isCompanionBound = true
            Log.i(TAG, "Bound to CompanionStatusService")
            loadAssociations()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            companionStatusService = null
            isCompanionBound = false
            Log.i(TAG, "Unbound from CompanionStatusService")
        }
    }

    init {
        bindServices()
    }

    fun bindServices() {
        val protectedIntent = Intent().apply {
            component = ComponentName(
                "com.android.development.apps.crossdevice.demo.protectedservice",
                "com.android.development.apps.crossdevice.demo.protectedservice.ProtectedService"
            )
        }
        try {
            val success = context.bindService(protectedIntent, protectedConnection, Context.BIND_AUTO_CREATE)
            Log.i(TAG, "bindService (ProtectedService) result: $success")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to bind to ProtectedService", e)
        }

        val companionIntent = Intent().apply {
            component = ComponentName(
                "com.android.development.apps.crossdevice.demo.samplecompanion",
                "com.android.development.apps.crossdevice.demo.samplecompanion.CompanionStatusService"
            )
        }
        try {
            val success = context.bindService(companionIntent, companionConnection, Context.BIND_AUTO_CREATE)
            Log.i(TAG, "bindService (CompanionStatusService) result: $success")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to bind to CompanionStatusService", e)
        }
    }

    fun loadAssociations() {
        if (isCompanionBound && companionStatusService != null) {
            try {
                _associations.value = companionStatusService!!.associations
                Log.i(TAG, "Loaded associations count: ${_associations.value.size}")
            } catch (e: Exception) {
                Log.e(TAG, "Failed to load associations", e)
            }
        }
    }

    fun generateAuthToken(
        obfuscatedDeviceId: String,
        deviceId: DeviceId?,
        executor: Executor,
        callback: (String?, String?) -> Unit
    ) {
        if (protectedService != null && deviceId != null) {
            try {
                protectedService!!.requestRemoteProtectedServiceAccess(
                    deviceId,
                    object : IProtectedServiceRequestCallback.Stub() {
                        override fun onTokenReceived(tokenBytes: ByteArray) {
                            val byteBuffer = ByteBuffer.wrap(tokenBytes)
                            val generatedUuid = UUID(byteBuffer.long, byteBuffer.long)
                            Log.i(TAG, "Masqueraded token generated: $generatedUuid")
                            callback(generatedUuid.toString(), null)
                        }

                        override fun onError(errorCode: Int, errorMsg: String?) {
                            Log.i(TAG, "Helper returned: $errorMsg, using direct API")
                            generateDirectToken(obfuscatedDeviceId, executor, callback)
                        }
                    }
                )
                return
            } catch (e: Exception) {
                Log.w(TAG, "Helper failed, falling back to direct API", e)
            }
        }

        generateDirectToken(obfuscatedDeviceId, executor, callback)
    }

    private fun generateDirectToken(
        obfuscatedDeviceId: String,
        executor: Executor,
        callback: (String?, String?) -> Unit
    ) {
        if (authPolicyManager == null) {
            callback(null, "AuthenticationPolicyManager not available")
            return
        }

        Log.i(TAG, "Generating direct token for obfuscatedDeviceId: $obfuscatedDeviceId")
        try {
            authPolicyManager!!.createCrossDeviceAuthenticationRequest(
                obfuscatedDeviceId,
                executor,
                object : OutcomeReceiver<ByteArray, CrossDeviceAuthenticationException> {
                    override fun onResult(result: ByteArray) {
                        val byteBuffer = ByteBuffer.wrap(result)
                        val generatedUuid = UUID(byteBuffer.long, byteBuffer.long)
                        Log.i(TAG, "Direct token generated successfully: $generatedUuid")
                        callback(generatedUuid.toString(), null)
                    }

                    override fun onError(error: CrossDeviceAuthenticationException) {
                        Log.e(TAG, "Failed to generate token", error)
                        callback(null, "Error (${error.errorCode}): ${error.message}")
                    }
                }
            )
        } catch (e: Exception) {
            Log.e(TAG, "Exception calling createCrossDeviceAuthenticationRequest", e)
            callback(null, e.message ?: "Unknown exception")
        }
    }

    fun sendTokenViaBluetooth(
        macAddress: String,
        token: ByteArray,
        callback: (Boolean, String?) -> Unit
    ) {
        Thread {
            var socket: BluetoothSocket? = null
            try {
                val device = bluetoothAdapter?.getRemoteDevice(macAddress.uppercase())
                if (device == null) {
                    callback(false, "Device not found")
                    return@Thread
                }
                Log.i(TAG, "Connecting to target agent: ${device.address}")
                socket = device.createRfcommSocketToServiceRecord(APP_TRANSPORT_UUID)
                socket.connect()
                Log.i(TAG, "Connected to target agent. Sending token...")
                socket.outputStream.write(token)
                socket.outputStream.flush()
                Log.i(TAG, "Token sent successfully")
                try { Thread.sleep(1000) } catch (e: InterruptedException) {}
                callback(true, null)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to send token via BT", e)
                callback(false, e.message ?: "Unknown error")
            } finally {
                try { socket?.close() } catch (e: IOException) {}
            }
        }.start()
    }

    fun generateQrCodeBitmap(text: String, size: Int): ImageBitmap? {
        try {
            val writer = QRCodeWriter()
            val bitMatrix = writer.encode(text, BarcodeFormat.QR_CODE, size, size)
            val width = bitMatrix.width
            val height = bitMatrix.height
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.RGB_565)
            for (x in 0 until width) {
                for (y in 0 until height) {
                    bitmap.setPixel(x, y, if (bitMatrix.get(x, y)) Color.BLACK else Color.WHITE)
                }
            }
            return bitmap.asImageBitmap()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to generate QR code", e)
            return null
        }
    }

    fun bytesToUuid(bytes: ByteArray): UUID {
        val byteBuffer = ByteBuffer.wrap(bytes)
        return UUID(byteBuffer.long, byteBuffer.long)
    }
}

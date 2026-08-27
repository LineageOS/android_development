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
import com.android.development.apps.crossdevice.demo.samplecompanion.ICompanionStatusService
import dagger.hilt.android.qualifiers.ApplicationContext
import java.nio.ByteBuffer
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Repository managing ProtectedService IPC and token verification. */
@Singleton
class ReceivingAgentRepository @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val TAG = "ReceivingAgentRepository"

    private var protectedService: IProtectedService? = null
    private val _isProtectedServiceBound = MutableStateFlow(false)
    val isProtectedServiceBound: StateFlow<Boolean> = _isProtectedServiceBound.asStateFlow()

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

    private val companionConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val companionService = ICompanionStatusService.Stub.asInterface(service)
            try {
                companionService?.setAgentRole(ICompanionStatusService.ROLE_RESPONDER)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to setAgentRole on CompanionStatusService", e)
            }
            Log.i(TAG, "Bound to CompanionStatusService")
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            Log.i(TAG, "Unbound from CompanionStatusService")
            bindServices()
        }
    }

    init {
        bindServices()
    }

    private fun bindServices() {
        val protectedIntent = Intent().apply {
            component = ComponentName(
                "com.android.development.apps.crossdevice.demo.protectedservice",
                "com.android.development.apps.crossdevice.demo.protectedservice.ProtectedService"
            )
        }
        try {
            val success = context.bindService(protectedIntent, connection, Context.BIND_AUTO_CREATE)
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

    /**
     * Verifies the given [tokenStr] using the ProtectedService.
     */
    fun verifyToken(tokenStr: String, callback: (Boolean, String?, String?) -> Unit) {
        val uuid = try {
            UUID.fromString(tokenStr)
        } catch (e: Exception) {
            callback(false, "Invalid UUID format", null)
            return
        }

        val tokenBytes = uuidToBytes(uuid)

        if (protectedService == null) {
            bindServices()
        }

        attemptVerification(tokenBytes, attemptsRemaining = 6, callback = callback)
    }

    private fun attemptVerification(
        tokenBytes: ByteArray,
        attemptsRemaining: Int,
        callback: (Boolean, String?, String?) -> Unit
    ) {
        try {
            protectedService!!.useProtectedService(
                tokenBytes,
                object : IProtectedServiceCallback.Stub() {
                    override fun onVerificationResult(
                        success: Boolean,
                        errorMsg: String?,
                        authenticatedMessage: String?
                    ) {
                        if (success || attemptsRemaining <= 1) {
                            callback(success, errorMsg, authenticatedMessage)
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
            callback(false, e.message ?: "Remote call failed", null)
        }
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

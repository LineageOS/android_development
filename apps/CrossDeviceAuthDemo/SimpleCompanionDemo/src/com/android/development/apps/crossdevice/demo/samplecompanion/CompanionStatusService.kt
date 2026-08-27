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

import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.os.Binder
import android.companion.CompanionDeviceManager
import android.companion.AssociationInfo
import android.os.UserHandle
import android.util.Log

import dagger.hilt.android.AndroidEntryPoint
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import javax.inject.Inject

/** Bound service exposing active CDM associations to other demo applications via AIDL. */
@AndroidEntryPoint(value = Service::class)
class CompanionStatusService : Hilt_CompanionStatusService() {
    private val TAG = "CompanionStatusService"

    @Inject
    lateinit var transportRepository: CompanionTransportRepository

    private val binder = object : ICompanionStatusService.Stub() {
        override fun getAssociations(): List<AssociationInfo> {
            val callingUid = Binder.getCallingUid()
            val callingUserId = UserHandle.getUserHandleForUid(callingUid).identifier
            Log.i(TAG, "getAssociations called from uid=$callingUid, userId=$callingUserId")

            val token = Binder.clearCallingIdentity()
            try {
                val userContext =
                    if (callingUserId == this@CompanionStatusService.userId) {
                        this@CompanionStatusService
                    } else {
                        createContextAsUser(UserHandle.of(callingUserId), 0)
                    }
                val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
                val list = cdm?.myAssociations ?: emptyList()
                Log.i(TAG, "Returning ${list.size} associations for userId=$callingUserId")
                return list
            } catch (e: Exception) {
                Log.e(TAG, "Error getting associations for userId=$callingUserId", e)
            } finally {
                Binder.restoreCallingIdentity(token)
            }
            return emptyList()
        }

        override fun setAgentRole(role: Int) {
            Log.i(TAG, "setAgentRole called with role=$role")
            transportRepository.setAgentRole(role)
        }

        override fun ensureTransportConnected(associationId: Int, macAddress: String): Boolean {
            Log.i(TAG, "ensureTransportConnected called for assoc=$associationId, mac=$macAddress")
            val latch = CountDownLatch(1)
            var connected = false
            transportRepository.ensureTransportConnected(associationId, macAddress) { result ->
                connected = result
                latch.countDown()
            }
            try {
                latch.await(5, TimeUnit.SECONDS)
            } catch (e: Exception) {
                Log.w(TAG, "Timed out waiting for transport connection for assoc=$associationId", e)
            }
            return connected
        }
    }

    override fun onBind(intent: Intent): IBinder {
        Log.i(TAG, "onBind")
        try {
            startService(Intent(this, SimpleCompanionService::class.java))
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start SimpleCompanionService on bind", e)
        }
        return binder
    }

    override fun onUnbind(intent: Intent): Boolean {
        Log.i(TAG, "onUnbind")
        return super.onUnbind(intent)
    }
}

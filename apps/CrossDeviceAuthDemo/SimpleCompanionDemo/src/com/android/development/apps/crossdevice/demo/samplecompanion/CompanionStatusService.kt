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
import android.util.Log

import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

/** Bound service exposing active CDM associations to other demo applications via AIDL. */
@AndroidEntryPoint(value = Service::class)
class CompanionStatusService : Hilt_CompanionStatusService() {
    private val TAG = "CompanionStatusService"

    @Inject
    lateinit var agentBoundRepository: AgentBoundRepository

    private val companionDeviceManager by lazy {
        getSystemService(CompanionDeviceManager::class.java)
    }

    private val binder = object : ICompanionStatusService.Stub() {
        override fun getAssociations(): List<AssociationInfo> {
            Log.i(TAG, "getAssociations called")
            if (companionDeviceManager == null) {
                Log.e(TAG, "CompanionDeviceManager is null")
                return emptyList()
            }
            val token = Binder.clearCallingIdentity()
            try {
                return companionDeviceManager!!.myAssociations
            } catch (e: Exception) {
                Log.e(TAG, "Error getting associations", e)
            } finally {
                Binder.restoreCallingIdentity(token)
            }
            return emptyList()
        }

        override fun setAgentRole(role: Int) {
            Log.i(TAG, "setAgentRole called with role=$role")
            agentBoundRepository.setAgentRole(role)
        }
    }

    override fun onBind(intent: Intent): IBinder {
        Log.i(TAG, "onBind")
        agentBoundRepository.setAgentBound(true)
        try {
            startService(Intent(this, SimpleCompanionService::class.java))
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start SimpleCompanionService on bind", e)
        }
        return binder
    }

    override fun onUnbind(intent: Intent): Boolean {
        Log.i(TAG, "onUnbind")
        agentBoundRepository.setAgentBound(false)
        return super.onUnbind(intent)
    }
}

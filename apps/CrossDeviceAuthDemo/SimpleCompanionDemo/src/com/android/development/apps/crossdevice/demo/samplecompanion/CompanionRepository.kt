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

import android.companion.AssociationInfo
import android.companion.AssociationRequest
import android.companion.CompanionDeviceManager
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.util.Log
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.Executor
import javax.inject.Inject
import javax.inject.Singleton

/** Repository managing Companion Device Manager (CDM) associations and companion service lifecycle. */
@Singleton
class CompanionRepository @Inject constructor(
    @ApplicationContext private val context: Context
) {
    private val TAG = "CompanionRepository"

    private val companionDeviceManager: CompanionDeviceManager? by lazy {
        context.getSystemService(CompanionDeviceManager::class.java)
    }

    private val _associations = MutableStateFlow<List<AssociationInfo>>(emptyList())
    val associations: StateFlow<List<AssociationInfo>> = _associations.asStateFlow()

    init {
        startCompanionService()
        refreshAssociations()
    }

    /**
     * Starts the SimpleCompanionService, responsible for handling system data transport and
     * observing device presence.
     */
    fun startCompanionService() {
        Log.i(TAG, "Starting SimpleCompanionService")

        try {
            val intent = Intent(context, SimpleCompanionService::class.java)
            context.startService(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start SimpleCompanionService", e)
        }
    }

    /**
     * Refreshes the list of active CDM associations and registers DeviceIds for associations that
     * are missing them.
     */
    fun refreshAssociations() {
        if (companionDeviceManager == null) {
            Log.e(TAG, "CompanionDeviceManager is null")
            _associations.value = emptyList()
            return
        }

        try {
            val list = companionDeviceManager?.myAssociations ?: emptyList()
            for (assoc in list) {
                if (assoc.deviceId == null && assoc.deviceMacAddress != null) {
                    try {
                        val deviceId = android.companion.DeviceId.Builder()
                            .setMacAddress(assoc.deviceMacAddress)
                            .setCustomId(assoc.id.toString())
                            .build()
                        companionDeviceManager?.createAndSetDeviceId(assoc.id, deviceId)
                        Log.i(TAG, "Registered DeviceId for association ${assoc.id}")
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed setting DeviceId for assoc ${assoc.id}: ${e.message}")
                    }
                }
            }

            _associations.value = companionDeviceManager?.myAssociations ?: emptyList()
            Log.i(TAG, "Loaded associations count: ${_associations.value.size}")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to load associations", e)
            _associations.value = emptyList()
        }
    }

    /**
     * Notifies the SimpleCompanionService to refresh its list of active CDM associations.
     */
    fun notifyServiceRefreshAssociations() {
        try {
            val intent = Intent(context, SimpleCompanionService::class.java).apply {
                action = "REFRESH_ASSOCIATIONS"
            }
            context.startService(intent)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to send REFRESH_ASSOCIATIONS intent to SimpleCompanionService", e)
        }
    }

    /**
     * Initiates a CDM association request.
     */
    fun associate(
        executor: Executor,
        onIntentSender: (IntentSender) -> Unit,
        onFailure: (String) -> Unit
    ) {
        if (companionDeviceManager == null) {
            onFailure("CompanionDeviceManager not available")
            return
        }

        Log.i(TAG, "Initiating CDM association request")
        val request = AssociationRequest.Builder()
            .setRemoteAiAgentSupported(true)
            .build()

        companionDeviceManager!!.associate(
            request,
            executor,
            object : CompanionDeviceManager.Callback() {
                override fun onDeviceFound(intentSender: IntentSender) {
                    Log.i(TAG, "CDM onDeviceFound: launching chooser")
                    onIntentSender(intentSender)
                }

                override fun onFailure(error: CharSequence?) {
                    val err = error?.toString() ?: "Unknown error"
                    Log.e(TAG, "CDM association onFailure: $err")
                    onFailure(err)
                }
            }
        )
    }

    /**
     * Disassociates the given association by [associationId] and refreshes the list
     * of associations.
     */
    fun disassociate(associationId: Int) {
        if (companionDeviceManager == null) {
            return
        }

        try {
            Log.i(TAG, "Disassociating associationId=$associationId")
            companionDeviceManager!!.disassociate(associationId)
            refreshAssociations()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to disassociate $associationId", e)
        }
    }

    /**
     * Disassociates all active CDM associations and refreshes the list of associations.
     */
    fun disassociateAll() {
        if (companionDeviceManager == null) {
            return
        }

        val list = companionDeviceManager?.myAssociations ?: emptyList()
        for (assoc in list) {
            try {
                Log.i(TAG, "Disassociating associationId=${assoc.id}")
                companionDeviceManager!!.disassociate(assoc.id)
            } catch (e: Exception) {
                Log.e(TAG, "Failed to disassociate ${assoc.id}", e)
            }
        }
        refreshAssociations()
    }
}

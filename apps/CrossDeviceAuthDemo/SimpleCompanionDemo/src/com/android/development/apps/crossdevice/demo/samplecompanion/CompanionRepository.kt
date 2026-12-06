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
import android.companion.DeviceId
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import android.util.Log
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import javax.inject.Inject
import javax.inject.Singleton

/** Repository managing Companion Device Manager (CDM) associations and companion service lifecycle. */
@Singleton
class CompanionRepository @Inject constructor(
    @ApplicationContext private val context: Context,
    private val companionDeviceManager: CompanionDeviceManager,
) {
    private val TAG = "CompanionRepository"
    private val backgroundExecutor = Executors.newSingleThreadExecutor()

    private var companionStatusService: ICompanionStatusService? = null
    private var isStatusServiceBound = false

    private val serviceConnection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            companionStatusService = ICompanionStatusService.Stub.asInterface(service)
            isStatusServiceBound = true
            Log.i(TAG, "Bound to CompanionStatusService")
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            companionStatusService = null
            isStatusServiceBound = false
            Log.i(TAG, "Unbound from CompanionStatusService")
        }
    }

    private val _associations = MutableStateFlow<List<AssociationInfo>>(emptyList())
    val associations: StateFlow<List<AssociationInfo>> = _associations.asStateFlow()

    init {
        bindCompanionStatusService()
        refreshAssociations()
    }

    private fun bindCompanionStatusService() {
        val intent = Intent().apply {
            component = ComponentName(
                "com.android.development.apps.crossdevice.demo.samplecompanion",
                "com.android.development.apps.crossdevice.demo.samplecompanion.CompanionStatusService"
            )
        }
        try {
            context.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to bind CompanionStatusService", e)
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
                        val deviceId = DeviceId.Builder()
                            .setMacAddress(assoc.deviceMacAddress)
                            .setCustomId(assoc.id.toString())
                            .build()
                        companionDeviceManager?.createAndSetDeviceId(assoc.id, deviceId)
                        Log.i(TAG, "Registered DeviceId for association ${assoc.id}")
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed setting DeviceId for assoc ${assoc.id}: ${e.message}")
                    }
                }

                val macAddress = assoc.deviceMacAddress?.toString()
                if (!macAddress.isNullOrEmpty() && !assoc.isNotifyOnDeviceNearby) {
                    try {
                        companionDeviceManager?.startObservingDevicePresence(macAddress)
                        Log.i(TAG, "Started observing device presence for $macAddress (assoc=${assoc.id})")
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to start observing device presence for assoc ${assoc.id}: ${e.message}")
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
     * Checks if trust pairing can be initiated from this device.
     *
     * Trust pairing requires an active outbound transport connection, which is only performed by
     * the originating (sending app) device in this demo.
     */
    fun isTrustPairingEnabled(): Boolean {
        val pm = context.packageManager
        val hasTarget = runCatching {
            pm.getPackageInfo(
                CompanionConstants.PACKAGE_AGENT_TARGET,
                PackageManager.PackageInfoFlags.of(PackageManager.MATCH_ANY_USER.toLong())
            )
        }.isSuccess
        return !hasTarget
    }

    /**
     * Requests CDM device trust pairing with [CompanionDeviceManager.TRUST_TYPE_SCREEN_AUTOMATION]
     * for the given [associationId].
     */
    fun requestTrustPairing(
        associationId: Int,
        executor: Executor,
        onIntentSender: (IntentSender) -> Unit,
        onSuccess: (AssociationInfo) -> Unit,
        onFailure: (String) -> Unit
    ) {
        if (!isTrustPairingEnabled()) {
            onFailure("Trust pairing must be initiated from the originating (sending) device.")
            return
        }

        if (companionDeviceManager == null) {
            onFailure("CompanionDeviceManager not available")
            return
        }

        val assoc = companionDeviceManager?.myAssociations?.find { it.id == associationId }
        if (assoc == null) {
            onFailure("Association $associationId not found")
            return
        }

        if (assoc.isTrusted && assoc.trustTypes != null
                && assoc.trustTypes.contains(CompanionDeviceManager.TRUST_TYPE_SCREEN_AUTOMATION)) {
            Log.i(TAG, "Association $associationId is already trusted with screen automation")
            onSuccess(assoc)
            return
        }

        val macAddress = assoc.deviceMacAddress?.toString()
        if (macAddress.isNullOrEmpty()) {
            onFailure("Association $associationId has no MAC address")
            return
        }

        bindCompanionStatusService()

        backgroundExecutor.execute {
            var connected = false
            try {
                if (companionStatusService != null) {
                    connected = companionStatusService!!.ensureTransportConnected(associationId, macAddress)
                } else {
                    Log.w(TAG, "CompanionStatusService not bound yet, attempting trust pairing anyway")
                }
            } catch (e: Exception) {
                Log.e(TAG, "Failed to ensure transport connected via CompanionStatusService", e)
            }

            if (!connected) {
                Log.w(TAG, "Transport connection not confirmed for assoc=$associationId, attempting trust pairing anyway")
            }
            executeTrustPairing(associationId, executor, onIntentSender, onSuccess, onFailure)
        }
    }

    private fun executeTrustPairing(
        associationId: Int,
        executor: Executor,
        onIntentSender: (IntentSender) -> Unit,
        onSuccess: (AssociationInfo) -> Unit,
        onFailure: (String) -> Unit
    ) {
        Log.i(TAG, "Requesting device trust pairing for associationId=$associationId")
        try {
            companionDeviceManager!!.requestDeviceTrustPairing(
                associationId,
                null,
                intArrayOf(CompanionDeviceManager.TRUST_TYPE_SCREEN_AUTOMATION),
                executor,
                object : CompanionDeviceManager.TrustPairingCallback() {
                    override fun onTrustPairingPending(intentSender: IntentSender) {
                        Log.i(TAG, "Trust pairing pending: launching consent intent for assoc=$associationId")
                        onIntentSender(intentSender)
                    }

                    override fun onTrustPairingCanceledFromRemote(
                        associationInfo: AssociationInfo,
                        cancelIntentSender: IntentSender
                    ) {
                        Log.w(TAG, "Trust pairing canceled from remote for assoc=${associationInfo.id}")
                        onFailure("Trust pairing canceled from remote")
                    }

                    override fun onDeviceTrusted(associationInfo: AssociationInfo) {
                        Log.i(TAG, "Trust pairing succeeded for assoc=${associationInfo.id}")
                        refreshAssociations()
                        onSuccess(associationInfo)
                    }

                    override fun onFailure(errorCode: Int) {
                        val errMsg = "Trust pairing failed (code $errorCode)"
                        Log.e(TAG, errMsg)
                        onFailure(errMsg)
                    }
                }
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to request trust pairing for assoc=$associationId", e)
            onFailure(e.message ?: "Unknown error")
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

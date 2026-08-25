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
import android.content.Intent
import android.content.IntentSender
import android.os.UserHandle
import android.util.Log
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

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

    @Inject lateinit var transportRepository: CompanionTransportRepository
    @Inject lateinit var companionRepository: CompanionRepository

    override fun onCreate() {
        super.onCreate()
        Log.i(TAG, "SimpleCompanionService onCreate")

        val associations = transportRepository.getAllAssociationsAcrossUsers()
        if (associations.isEmpty()) {
            Log.w(TAG, "No companion associations configured for package across users")
        } else {
            for (assoc in associations) {
                if (assoc.deviceId == null) {
                    Log.e(TAG, "Association ${assoc.id} (user ${assoc.userId}) is missing DeviceId")
                }
            }
        }

        transportRepository.registerTransportAttachmentDelegate(
            onAttach = { id, inStream, outStream ->
                try {
                    attachSystemDataTransport(id, inStream, outStream)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed attachSystemDataTransport for assoc=$id", e)
                }
            },
            onDetach = { id ->
                try {
                    detachSystemDataTransport(id)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed detachSystemDataTransport for assoc=$id", e)
                }
            },
        )
        transportRepository.startServer()
        observeAllAssociations()
    }

    override fun onDestroy() {
        super.onDestroy()

        transportRepository.unregisterTransportAttachmentDelegate()
        transportRepository.stopServer()
        transportRepository.detachAllTransports()
    }

    // Handle Action Requests from CDM
    override fun onActionRequested(associationInfo: AssociationInfo, request: ActionRequest) {
        transportRepository.handleActionRequest(associationInfo, request)
    }

    override fun onDeviceDisappeared(associationInfo: AssociationInfo) {
        transportRepository.onDeviceDisappeared(associationInfo)
    }

    private fun observeAllAssociations() {
        val associations = transportRepository.getAllAssociationsAcrossUsers()
        Log.i(TAG, "observeAllAssociations count: ${associations.size}")

        for (assoc in associations) {
            val macAddress = assoc.deviceMacAddress?.toString()
            if (!macAddress.isNullOrEmpty()) {
                try {
                    val userContext = createContextAsUser(UserHandle.of(assoc.userId), 0)
                    val cdm = userContext.getSystemService(CompanionDeviceManager::class.java)
                    cdm?.startObservingDevicePresence(macAddress)
                } catch (e: Exception) {
                    Log.e(TAG, "Failed startObservingDevicePresence for $macAddress (assoc=${assoc.id}, user=${assoc.userId})", e)
                }
            }
        }
    }

    override fun onTrustPairingResponsePending(
        associationInfo: AssociationInfo,
        intentSender: IntentSender
    ) {
        Log.i(TAG, "onTrustPairingResponsePending for association: ${associationInfo.id}")
        try {
            val fillInIntent = Intent().apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            intentSender.sendIntent(
                /* context= */ this,
                /* code= */ 0,
                /* intent= */ fillInIntent,
                /* onFinished= */ null,
                /* handler= */ null
            )
            Log.i(TAG, "Triggered trust pairing responder UI on responder device")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to launch trust pairing responder UI", e)
        }
    }

    override fun onTrustPairingCanceledFromRemote(
        associationInfo: AssociationInfo,
        cancelIntentSender: android.content.IntentSender
    ) {
        Log.i(TAG, "onTrustPairingCanceledFromRemote for association: ${associationInfo.id}")
        try {
            val fillInIntent = android.content.Intent().apply {
                addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            cancelIntentSender.sendIntent(
                /* context= */ this,
                /* code= */ 0,
                /* intent= */ fillInIntent,
                /* onFinished= */ null,
                /* handler= */ null
            )
        } catch (e: Exception) {
            Log.e(TAG, "Failed to launch cancel intent", e)
        }
    }

    override fun onDeviceTrusted(associationInfo: AssociationInfo) {
        Log.i(
            TAG,
            "onDeviceTrusted for association: ${associationInfo.id}, isTrusted=${associationInfo.isTrusted}, trustTypes=${associationInfo.trustTypes?.contentToString()}"
        )
        companionRepository.refreshAssociations()
    }
}

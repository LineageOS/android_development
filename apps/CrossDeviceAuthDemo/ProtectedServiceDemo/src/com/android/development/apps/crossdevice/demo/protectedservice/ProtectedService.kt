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

package com.android.development.apps.crossdevice.demo.protectedservice

import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.Signature
import android.os.IBinder
import android.security.authenticationpolicy.AuthenticationPolicyManager
import android.security.authenticationpolicy.CrossDeviceAuthenticatedMessage
import android.security.authenticationpolicy.CrossDeviceAuthenticationException
import android.security.authenticationpolicy.CrossDeviceAuthenticationSourceDeviceInfo
import android.companion.DeviceId
import android.companion.CompanionDeviceManager
import android.companion.AssociationInfo
import android.os.OutcomeReceiver
import android.os.Binder
import android.os.RemoteException
import android.os.UserHandle
import android.util.Log
import dagger.hilt.android.AndroidEntryPoint
import java.nio.ByteBuffer
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import javax.inject.Inject

/**
 * A fake "Protected service" that integrates with AuthenticationManager to guard access to itself
 * using the cross-device authentication framework.
 */
@AndroidEntryPoint(value = Service::class)
class ProtectedService : Hilt_ProtectedService() {
    private val TAG = "ProtectedService"

    @Inject lateinit var authPolicyManager: AuthenticationPolicyManager
    @Inject lateinit var companionDeviceManager: CompanionDeviceManager
    @Inject lateinit var masqueradeRepository: MasqueradeRepository
    @Inject lateinit var logStore: VerificationLogStore

    override fun onCreate() {
        super.onCreate()

        ensureDeviceIds()
    }

    private val binder = object : IProtectedService.Stub() {
        override fun useProtectedService(token: ByteArray, callback: IProtectedServiceCallback) {
            val callingUid = Binder.getCallingUid()
            val callingPackages = packageManager.getPackagesForUid(callingUid)
            if (callingPackages.isNullOrEmpty()) {
                try {
                    callback.onVerificationResult(false, "Unknown calling package", null)
                } catch (e: RemoteException) {
                    Log.e(TAG, "Failed to call callback", e)
                }
                return
            }

            val callingPackage = callingPackages[0]

            Log.i(TAG, "useProtectedService called by package: $callingPackage")
            logStore.addLog(formatLog("Verification requested by package: $callingPackage"))

            val requestUuid = try {
                val byteBuffer = ByteBuffer.wrap(token)
                UUID(byteBuffer.long, byteBuffer.long).toString()
            } catch (e: Exception) {
                "Unknown"
            }

            // Verify the token using the AuthenticationPolicyManager
            authPolicyManager.parseCrossDeviceAuthenticationRequest(
                token,
                callingPackage,
                Runnable::run,
                object : OutcomeReceiver<CrossDeviceAuthenticatedMessage, CrossDeviceAuthenticationException> {
                    override fun onResult(result: CrossDeviceAuthenticatedMessage) {
                        Log.i(TAG, "Verification success for $callingPackage")

                        // In a real service, you may want to perform additional checks on the
                        // CrossDeviceAuthenticatedMessage, before granting access to the caller.
                        // In this example, the "protected service" doesn't do anything other
                        // than show the result to the user via the UI.

                        logStore.addLog(formatLog("SUCCESS: Access granted."))
                        logStore.setAuthResult(true, requestUuid)
                        val messageStr = if (result.toString().startsWith("android.security.authenticationpolicy.CrossDeviceAuthenticatedMessage@")) {
                            "CrossDeviceAuthenticatedMessage(\n" +
                                "  deviceId=${result.sourceDeviceId},\n" +
                                "  callingPackage=${result.callingPackage.packageName},\n" +
                                "  userId=${result.callingPackage.user.identifier},\n" +
                                "  callingPackageInForeground=${result.isCallingPackageInForeground},\n" +
                                "  isDeviceSecure=${result.isDeviceSecure},\n" +
                                "  isDeviceLocked=${result.isDeviceLocked},\n" +
                                "  timestamp=${result.timestamp}\n" +
                                ")"
                        } else {
                            result.toString()
                        }
                        try {
                            callback.onVerificationResult(true, "", messageStr)
                        } catch (e: RemoteException) {
                            Log.e(TAG, "Failed to call callback", e)
                        }
                    }

                    override fun onError(error: CrossDeviceAuthenticationException) {
                        Log.e(TAG, "Verification failed: ${error.message}")

                        // In a real service, stop here and prvent the caller from using your
                        // service and handle the error appropriately.

                        logStore.addLog(formatLog("FAILURE: Access denied (${error.message})"))
                        logStore.setAuthResult(false, requestUuid)
                        try {
                            callback.onVerificationResult(false, error.message ?: "Unknown error", null)
                        } catch (e: RemoteException) {
                            Log.e(TAG, "Failed to call callback", e)
                        }
                    }
                }
            )
        }

        // Do not do this in a real implementation. This is for demo purposes only using the "masquerade" feature.
        override fun requestRemoteProtectedServiceAccess(deviceId: DeviceId, callback: IProtectedServiceRequestCallback) {
            val callingUid = Binder.getCallingUid()
            val callingUserId = UserHandle.getUserId(callingUid)
            val callingPackages = packageManager.getPackagesForUid(callingUid)
            if (callingPackages.isNullOrEmpty()) {
                try {
                    callback.onError(-1, "Unknown calling package")
                } catch (e: RemoteException) {
                    Log.e(TAG, "Failed to call callback", e)
                }
                return
            }

            val callingPackage = callingPackages[0]

            Log.i(TAG, "requestRemoteProtectedServiceAccess called by package: $callingPackage for device: $deviceId, userId: $callingUserId")

            val config = masqueradeRepository.getMasqueradeConfig()
            Log.i(TAG, "requestRemoteProtectedServiceAccess: isEnabled=${config.isEnabled}, deviceType=${config.deviceType}")
            if (config.isEnabled) {
                val targetPkg = config.packageName.ifEmpty { callingPackage }
                val uuid = UUID.randomUUID()
                val deviceProps = CrossDeviceAuthenticationSourceDeviceInfo.Builder(uuid)
                    .setPackageName(targetPkg)
                    .setCallingPackageAliases(listOf("com.android.development.apps.crossdevice.demo.agenttarget"))
                    .setCallingPackageInForeground(config.isPackageInForeground)
                    .setDeviceSecure(config.isDeviceSecure)
                    .setDeviceLocked(config.isDeviceLocked)
                    .setDeviceWatch(config.deviceType == DeviceType.WATCH)
                    .setDevicePc(config.deviceType == DeviceType.PC)
                    .setDeviceAutomotive(config.deviceType == DeviceType.AUTOMOTIVE)
                    .setDeviceXrPeripheral(config.deviceType == DeviceType.XR)
                    .setCurrentSignatures(getAppSignatures(this@ProtectedService, targetPkg))
                    .setUserId(callingUserId)
                    .build()

                authPolicyManager.createTestCrossDeviceAuthenticationRequest(
                    deviceProps,
                    deviceId,
                    true,
                    Runnable::run,
                    object : OutcomeReceiver<ByteArray, CrossDeviceAuthenticationException> {
                        override fun onResult(token: ByteArray) {
                            Log.i(TAG, "Test token generated successfully")

                            try {
                                callback.onTokenReceived(token)
                            } catch (e: RemoteException) {
                                Log.e(TAG, "Failed to call callback", e)
                            }
                        }

                        override fun onError(error: CrossDeviceAuthenticationException) {
                            Log.e(TAG, "Failed to generate test token: ${error.message}")

                            try {
                                callback.onError(error.errorCode, error.message ?: "Unknown error")
                            } catch (e: RemoteException) {
                                Log.e(TAG, "Failed to call callback", e)
                            }
                        }
                    }
                )
            } else {
                Log.i(TAG, "Masquerade is OFF: returning error so client falls back to real API")
                try {
                    callback.onError(0, "Masquerade not enabled")
                } catch (e: RemoteException) {
                    Log.e(TAG, "Failed to call callback", e)
                }
            }
        }

        override fun isMasqueradingEnabled(): Boolean {
            return masqueradeRepository.getMasqueradeConfig().isEnabled
        }
    }

    override fun onBind(intent: Intent): IBinder {
        return binder
    }

    private fun formatLog(message: String): String {
        val sdf = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
        return "[${sdf.format(Date())}] $message"
    }

    private fun getAppSignatures(context: Context, pkgName: String = context.packageName): List<Signature> {
        return try {
            val packageInfo = context.packageManager.getPackageInfo(
                pkgName,
                PackageManager.GET_SIGNING_CERTIFICATES
            )
            packageInfo.signingInfo?.apkContentsSigners?.toList() ?: emptyList()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to get app signatures for $pkgName", e)
            emptyList()
        }
    }

    private fun ensureDeviceIds() {
        try {
            val associations = companionDeviceManager.myAssociations ?: emptyList()
            for (assoc in associations) {
                if (assoc.deviceId == null) {
                    val baseDeviceId = assoc.deviceMacAddress?.let {
                        DeviceId.Builder().setMacAddress(it).setCustomId(assoc.id.toString()).build()
                    }
                    if (baseDeviceId != null) {
                        val newDeviceId = companionDeviceManager.createAndSetDeviceId(assoc.id, baseDeviceId)
                        Log.i(TAG, "Successfully registered DeviceId for assoc ${assoc.id}: $newDeviceId")
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to ensure DeviceIds", e)
        }
    }
}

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

package com.android.development.apps.crossdeviceauth.debug

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Repository to manage and persist masquerade configuration settings. */
@Singleton
class MasqueradeRepository @Inject constructor(
    @ApplicationContext private val appContext: Context
) {
    private val prefs by lazy {
        appContext.getSharedPreferences("masquerade_prefs", Context.MODE_PRIVATE)
    }

    private val _masqueradeConfigFlow = MutableStateFlow(getMasqueradeConfig())
    /** Exposes the current masquerade configuration. */
    val masqueradeConfigFlow: StateFlow<MasqueradeConfig> =
        _masqueradeConfigFlow.asStateFlow()

    /** Returns the current masquerade configuration. */
    fun getMasqueradeConfig(): MasqueradeConfig {
        val enabled = prefs.getBoolean("enabled", false)
        val deviceTypeStr = prefs.getString(
            "device_type",
            DeviceType.WATCH.name
        ) ?: DeviceType.WATCH.name
        val deviceType = try {
            DeviceType.valueOf(deviceTypeStr)
        } catch (e: Exception) {
            DeviceType.WATCH
        }
        val packageName = prefs.getString(
            "package_name",
            appContext.packageName
        ) ?: appContext.packageName
        val inForeground = prefs.getBoolean("in_foreground", true)
        val secure = prefs.getBoolean("secure", true)
        val locked = prefs.getBoolean("locked", false)

        return MasqueradeConfig(enabled, deviceType, packageName, inForeground, secure, locked)
    }

    /** Saves the given [masqueradeConfig] to persistent storage. */
    fun saveMasqueradeConfig(config: MasqueradeConfig) {
        prefs.edit().apply {
            putBoolean("enabled", config.isEnabled)
            putString("device_type", config.deviceType.name)
            putString("package_name", config.packageName)
            putBoolean("in_foreground", config.isPackageInForeground)
            putBoolean("secure", config.isDeviceSecure)
            putBoolean("locked", config.isDeviceLocked)
            apply()
        }

        _masqueradeConfigFlow.value = config
    }

    /** Resets the masquerade configuration to the default values. */
    fun resetMasqueradeConfig() {
        saveMasqueradeConfig(MasqueradeConfig(packageName = appContext.packageName))
    }
}

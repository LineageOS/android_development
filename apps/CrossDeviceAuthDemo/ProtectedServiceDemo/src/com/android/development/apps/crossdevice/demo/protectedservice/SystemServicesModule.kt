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

import android.companion.CompanionDeviceManager
import android.content.Context
import android.security.authenticationpolicy.AuthenticationPolicyManager
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

/**
 * Hilt module providing Android system services for ProtectedServiceDemo.
 */
@Module
@InstallIn(SingletonComponent::class)
object SystemServicesModule {

    @Provides
    @Singleton
    fun provideAuthenticationPolicyManager(
        @ApplicationContext context: Context,
    ): AuthenticationPolicyManager {
        return context.getSystemService(AuthenticationPolicyManager::class.java)
            ?: error("AuthenticationPolicyManager not available")
    }

    @Provides
    @Singleton
    fun provideCompanionDeviceManager(
        @ApplicationContext context: Context,
    ): CompanionDeviceManager {
        return context.getSystemService(CompanionDeviceManager::class.java)
            ?: error("CompanionDeviceManager not available")
    }
}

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

import java.util.UUID

/** Shared constants for Companion Device Manager demo services and applications. */
object CompanionConstants {
    /**
     * Standard UUID used for RFCOMM Bluetooth socket communication between companion devices.
     */
    const val BASE_UUID_STRING: String = "6a4f9a06-a67b-4861-a1e6-42d76f08147d"
    val SYSTEM_TRANSPORT_UUID: UUID = UUID.fromString(BASE_UUID_STRING)

    const val PACKAGE_AGENT_SOURCE: String =
        "com.android.development.apps.crossdevice.demo.agentsource"
    const val PACKAGE_AGENT_TARGET: String =
        "com.android.development.apps.crossdevice.demo.agenttarget"

    /**
     * Deterministically derives a unique RFCOMM Service UUID for a given [userId].
     *
     * - For userId 0 (primary user), this returns [SYSTEM_TRANSPORT_UUID] unchanged (0x...147d).
     * - For any other userId, it offsets the lowest 16 bits of the least significant 64 bits
     *   by [userId], ensuring each user has a dedicated RFCOMM server/client channel without collisions.
     */
    fun getTransportUuidForUser(userId: Int): UUID {
        val mostSig = SYSTEM_TRANSPORT_UUID.mostSignificantBits
        val baseLeast = SYSTEM_TRANSPORT_UUID.leastSignificantBits and -0x10000L
        val offset = (0x147dL + (userId and 0xFFFF)) and 0xFFFFL
        return UUID(mostSig, baseLeast or offset)
    }
}

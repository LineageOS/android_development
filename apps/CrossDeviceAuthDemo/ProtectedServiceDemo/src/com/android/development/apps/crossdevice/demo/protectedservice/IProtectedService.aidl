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

package com.android.development.apps.crossdevice.demo.protectedservice;

import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedServiceCallback;
import com.android.development.apps.crossdevice.demo.protectedservice.IProtectedServiceRequestCallback;
import android.companion.DeviceId;

/** AIDL interface for accessing this fake "Protected Service". */
interface IProtectedService {
    /**
     * Called by ReceivingAgentAppDemo to use the fake "protected service" given a cross-device
     * token.
     *
     * In a real implementation, this would be some system service that uses the token to determine
     * whether to grant access to the calling app via APIs like
     * {@code AuthenticationManager#parseCrossDeviceAuthenticationRequest(...)}.
     */
    void useProtectedService(in byte[] token, IProtectedServiceCallback callback);

    /** Called by SendingAgentAppDemo to request a token using the `@TestApi`.
     *
     * This cannot be used in a real implementation. It exists here to enable the masquerading
     * feature in this demo.
     */
    void requestRemoteProtectedServiceAccess(in DeviceId deviceId, IProtectedServiceRequestCallback callback);

    /** Returns whether masquerade mode is currently enabled. */
    boolean isMasqueradingEnabled();
}

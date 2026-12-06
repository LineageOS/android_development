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

package com.android.development.apps.crossdevice.demo.samplecompanion;

import android.companion.AssociationInfo;

/**
 * AIDL interface for querying active Companion Device Manager associations.
 *
 * Note: In a real implementation, this AIDL API or an equivalent would be used by the sending or
 * receiving agent app to query the companion app for information about the connected devices and
 * their associations. Only shared what is necessary for the agent app to function. For example,
 * things like the DeviceId should not be shared.
 */
interface ICompanionStatusService {
    // Unknown role
    const int ROLE_UNKNOWN = 0;
    // Initiator role (i.e. remote agent requesting authentication)
    const int ROLE_INITIATOR = 1;
    // Responder role (i.e. local agent responding to authentication request)
    const int ROLE_RESPONDER = 2;

    // Returns the list of active CompanionDeviceManager associations
    List<AssociationInfo> getAssociations();
    // Sets the role of the agent app.
    void setAgentRole(int role);
    // Ensures the transport is connected and attached to CDM for the given associationId
    boolean ensureTransportConnected(int associationId, String macAddress);
}

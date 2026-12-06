# AuthenticationPolicyManager Cross-Device Authentication Demo

This directory contains a set of demo apps to showcase the system-level
cross-device authentication APIs in `AuthenticationPolicyManager`.

> [!NOTE] For a high-level conceptual overview and security policy description
> of the framework, read the
> [**Cross-Device Authentication Developer Guide**](../../frameworks/base/core/java/android/security/authenticationpolicy/CrossDeviceAuthentication.md)
> first.

Each app plays a distinct role. The cross-device authentication framework is
meant to guard some **Protected Service** that runs on a target device. The
protected service is typically an Android service that is called by a **3P Agent
App**, which is installed and runs on both the source and the target device.
Finally, communication between the devices must be coordinated via a **System
Companion** app (i.e. a watch companion app that manages a watch/phone pairing).

For example, this service could be used to create an API allows an app
running on a peripheral (watch, car, etc.) to perform some action on the user's
connected phone. The app would first create a request on the peripheral,
via `AuthenticationPolicyManager`, and then transfer the returned token to the
its associated app on the phone. The app on the phone would then use this token
to invoke that API, which would check with `AuthenticationPolicyManager` to
verify that the token is authorized before proceeding. The devices must be
connected via a companion app of some kind to manage the secure communication
channels between the devices.

--------------------------------------------------------------------------------

## 1. APKs, Roles, and Packages

APK Name                    | Package Name                                                     | Role                                                                                       | Signing Certificate                           | Partition
:-------------------------- | :--------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :-------------------------------------------- | :--------
**`ProtectedServiceDemo`**  | `com.android.development.apps.crossdevice.demo.protectedservice` | Mimics a system service protected by the framework. Calls the `parse` / verification API.  | `platform`                                    | `system/priv-app`
**`SendingAgentAppDemo`**   | `com.android.development.apps.crossdevice.demo.agentsource`      | 3P Agent App on the source device. Initiates token generation (direct flow).               | `testkey` (AOSP default)                      | `system/app` (3P)
**`ReceivingAgentAppDemo`** | `com.android.development.apps.crossdevice.demo.agenttarget`      | 3P Agent App on the target device. Receives token and requests access to ProtectedService. | `receiving_agent_demo_cert` (`verifier_mock`) | `system/app` (3P)
**`SimpleCompanionDemo`**   | `com.android.development.apps.crossdevice.demo.samplecompanion`  | Privileged companion app that manages CDM associations and system-level RFCOMM transports. | `platform`                                    | `system/priv-app`

> **Note on Certificates & Trust Verification:** To demonstrate cross-app
> signature verification with distinct keys without needing multiple custom key
> stores in the tree, `SendingAgentAppDemo` is signed with the standard AOSP
> `testkey`, while `ReceivingAgentAppDemo` is signed with a custom self-signed
> mock certificate (`certs/verifier_mock`).
> `ReceivingAgentAppDemo/AndroidManifest.xml` includes the
> `CROSS_DEVICE_TRUSTED_CERTIFICATES` property specifying the SHA-256
> fingerprint of `testkey` to trust requests initiated by `SendingAgentAppDemo`.

--------------------------------------------------------------------------------

## 2. Architecture & Masquerade Mode

### The Role of SimpleCompanionDemo (System Transport Layer)

Before any cross-device authentication can occur, `SimpleCompanionDemo` on both
devices establishes the companion association and underlying system transport:

1.  **CDM Association**: Pairs the devices via
    `CompanionDeviceManager.associate(...)` and
    `CompanionDeviceManager.requestDeviceTrustPairing(...)` with one of the
    supported trust types like
    `CompanionDeviceManager.TRUST_TYPE_SCREEN_AUTOMATION`.
2.  **DeviceId Registration**: Registers the associated device ID via
    `CompanionDeviceManager.createAndSetDeviceId(...)`.
3.  **System Transport Attachment**: Binds a secure system-level RFCOMM
    Bluetooth socket and attaches it to CDM via
    `attachSystemDataTransport(...)`.
4.  **Device Presence**: Invokes
    `CompanionDeviceManager.startObservingDevicePresence(...)` when needed to
    ensure that the presence status of the devices they are managing is
    published to the all relevant system services.

This system transport channel is used under the hood by
`AuthenticationPolicyManager` to validate device identity and exchange
cryptographic verification tokens between the two devices.

### Masquerade Mode vs. Real Production API

Android's platform security policy restricts cross-device authentication token
generation to supported source device form factors: **Watch**, **PC**, and
**Automotive**. Standard phone hardware (such as Pixel phones) is not yet a
supported source device type under production security policy.

These demo apps implement a "Masquerade" mode to enable developers to build and
test cross-device authentication flows using standard phone hardware:

-   **Masquerade Mode ON (Default)**: `SendingAgentAppDemo` queries
    `ProtectedServiceDemo` over AIDL and invokes
    `createTestCrossDeviceAuthenticationRequest(...)`. This generates a test
    token masquerading as a Watch (or PC / Automotive as configured in
    `ProtectedServiceDemo` settings), allowing full end-to-end verification to
    succeed on phone hardware. This uses a `@TestApi` and cannot be used in a
    real implementation.
-   **Masquerade Mode OFF**: `SendingAgentAppDemo` bypasses test properties and
    calls the public API `createCrossDeviceAuthenticationRequest(...)`. When
    running this demo on an unsupported form factor with masquerade mode off, it
    will always fail verification with `"Unsupported device type"`. Use this API
    only in a real implementation.

### Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant SourceComp as SimpleCompanion (Source)
    participant SourceAgent as SendingAgentApp (Source)
    participant SourceAPM as APM / CDM (Source)
    participant TargetComp as SimpleCompanion (Target)
    participant TargetAgent as ReceivingAgentApp (Target)
    participant TargetService as ProtectedService (Target)
    participant TargetAPM as APM / CDM (Target)

    rect rgb(240, 245, 255)
    note over SourceComp,TargetComp: Prerequisite: CDM System Transport Setup
    SourceComp->>SourceAPM: createAndSetDeviceId() & attachSystemDataTransport()
    TargetComp->>TargetAPM: createAndSetDeviceId() & attachSystemDataTransport()
    SourceComp<<-->>TargetComp: Secure RFCOMM System Data Transport Active
    end

    User->>SourceAgent: Tap "Generate Auth QR Code"
    alt Masquerade Mode ON
        SourceAgent->>TargetService: requestRemoteProtectedServiceAccess(deviceId)
        TargetService->>SourceAPM: createTestCrossDeviceAuthenticationRequest(deviceProps, ...)
    else Masquerade Mode OFF
        SourceAgent->>SourceAPM: createCrossDeviceAuthenticationRequest(obfuscatedDeviceId, ...)
    end
    SourceAPM-->>SourceAgent: Return Token (UUID)
    SourceAgent->>User: Display QR Code (UUID) & TTL Countdown Timer

    User->>TargetAgent: Scan QR Code (or input UUID)
    Note over TargetAgent: ReceivingAgentApp receives UUID

    User->>TargetAgent: Tap "Request Access to Protected Service"
    TargetAgent->>TargetService: Bind & call useProtectedService(tokenBytes)
    TargetService->>TargetAPM: parseCrossDeviceAuthenticationRequest(token, callingPackage, ...)
    TargetAPM<<-->>SourceAPM: Validate Token over CDM System Transport
    TargetAPM-->>TargetService: Return Verification Result
    TargetService-->>TargetAgent: Return onVerificationResult(success)
    TargetAgent->>User: Display "Access Granted!" or error message
```

--------------------------------------------------------------------------------

## 3. How to Build & Install

### Step 1: Build the APKs

From your workspace top directory, build all 4 modules:

```bash
m ProtectedServiceDemo SendingAgentAppDemo ReceivingAgentAppDemo SimpleCompanionDemo
```

### Step 2: Install on Devices

Use the `install_demo.sh` script to install the correct components on each
device.

1.  **Install on Device A (Source / Originator):**

    ```bash
    ./development/apps/CrossDeviceAuthDemo/install_demo.sh -r originator -s <DEVICE_A_SERIAL>
    ```

2.  **Install on Device B (Target / Verifier):**

    ```bash
    ./development/apps/CrossDeviceAuthDemo/install_demo.sh -r verifier -s <DEVICE_B_SERIAL>
    ```

*Note: Use the `--reset-pairing` flag if you want to clear existing Bluetooth
pairings and CDM associations before installing.*

*Note: Use the `--multiuser` flag to configure a managed Work Profile with TestDPC
as the profile owner, automatically bypass manual setup wizard steps, and install
the demo apps across both personal and work profiles.*

--------------------------------------------------------------------------------

## 4. How to Run the Demo

Before starting, set the bluetooth names and pair the two devices via Bluetooth
Settings:

1.  Open **Settings -> Connected devices -> Connection preferences -> Bluetooth
    -> Device name**. Set the name on both devices to include `"cross"` (e.g.,
    `"Cross Source"` and `"Cross Target"`).
2.  Open **Settings -> Connected devices** on both devices, tap **Pair new
    device** on one device, and accept the pairing prompt on both devices.

### Step 1: Establish CDM Association

1.  Launch **Simple Companion Demo** on both devices.
2.  On **Device A**, tap **Associate with Remote Device** and select **Device
    B** from the chooser.
3.  On **Device B**, tap **Associate with Remote Device** and select **Device
    A** from the chooser.

### Step 2: Run the Cross-Device Auth Flow

1.  Launch **Sending Agent App** on **Device A**.
2.  *(Optional)* Toggle **Masquerade Mode**:
    -   **ON (Default)**: Generates test tokens masquerading as a
        Watch/PC/Automotive form factor. Tap the card to open **Protected
        Service Demo** and configure device parameters.
    -   **OFF**: Uses the real system API
        `createCrossDeviceAuthenticationRequest(...)`. Verification will fail
        with `"Unsupported device type"` when tested on standard phone hardware.
3.  Tap **Generate Auth QR Code**. A QR code, UUID token, and 5-minute TTL
    countdown timer will be displayed.
4.  Launch **Receiving Agent App** on **Device B**.
5.  Tap **Scan** and scan the QR code from Device A (or enter the UUID
    manually).
6.  *(Optional)* Launch **Protected Service Demo** on **Device B** to view
    real-time verification logs.
7.  On **Receiving Agent App** (Device B), tap **Request Access to Protected
    Service**.
8.  Observe the status change to **Access Granted!** on **Receiving Agent App**
    and **SUCCESS** in **Protected Service Demo** logs.

*Note: Stopping or backgrounding `SendingAgentAppDemo` or
`ReceivingAgentAppDemo` automatically resets their UI state to clear expired
tokens.*

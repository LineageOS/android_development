# AuthenticationPolicyManager Cross-Device Authentication Demo

This directory contains a set of demo apps to showcase the system-level
cross-device authentication APIs in `AuthenticationPolicyManager`.

Each app plays a distinct role. The cross-device authentication framework is
meant to guard some **Protected Service** that runs on a target device. The
protected service is typically an Android service that is called by a **3P Agent
App**, which is installed and runs on both the source and the target device.
Finally, communication between the devices must be coordinated via a **System
Companion** app (i.e. a watch companion app that manages a watch/phone pairing).

For example, this service is used by the ComputerControl API to allow a 3P app
running on a peripheral (watch, car, etc.) to automate a request on the user's
connected phone. The agent app must first create a request on the peripheral,
via AuthenticationPolicyManager, and then transfer the returned token to the
agent app on the phone. The app on the phone can then use this token to call the
ComputerControl API, which will check with AuthenticationPolicyManager to ensure
the request is authorized before proceeding. The devices must be connected via a
companion app of some kind to manage the secure communication channels between
the devices.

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

## 2. Architecture & Flows

### The Role of SimpleCompanionDemo (System Transport Layer)
Before any cross-device authentication can occur, `SimpleCompanionDemo` on both devices establishes the companion association and underlying system transport:
1. **CDM Association**: Pairs the devices via `CompanionDeviceManager.associate(...)` with `remoteAiAgentSupported=true`.
2. **DeviceId Registration**: Registers the associated device ID via `CompanionDeviceManager.createAndSetDeviceId(...)`.
3. **System Transport Attachment**: Binds a secure system-level RFCOMM Bluetooth socket and attaches it to CDM via `attachSystemDataTransport(...)`.

This system transport channel is used under the hood by `AuthenticationPolicyManager` to validate device identity and exchange cryptographic verification tokens between the two devices.

### Cross-Device Authentication Flow (3P App Direct)

The 3P App interacts directly with `AuthenticationPolicyManager` on the source device.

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
    SourceAgent->>SourceAPM: createCrossDeviceAuthenticationRequest(obfuscatedDeviceId, ...)
    SourceAPM-->>SourceAgent: Return Token (UUID)
    SourceAgent->>User: Display QR Code (UUID)

    User->>TargetAgent: Scan QR Code (or input UUID)
    Note over TargetAgent: ReceivingAgentApp now has the UUID

    TargetAgent->>TargetService: Bind & call useProtectedService(tokenBytes)
    TargetService->>TargetAPM: parseCrossDeviceAuthenticationRequest(token, callingPackage, ...)
    TargetAPM<<-->>SourceAPM: Validate Token over CDM System Transport
    TargetAPM-->>TargetService: Return Verification Result
    TargetService-->>TargetAgent: Return onVerificationResult(success)
    TargetService->>User: Show "SUCCESS" or "FAILURE" on UI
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

--------------------------------------------------------------------------------

## 4. How to Run the Demo

Before starting, set the bluetooth names and pair the two devices via Bluetooth
Settings:

1.  Open Settings -> Connected devices -> Connection preferences -> Bluetooth ->
    Device name. Set the name to anything with "cross" in the name, such as
    "Cross Source" and "Cross Target".
2.  Open Settings -> Connected devices on both devices and then click "Pair new
    device" on one of them and accept the pairing on both devices when prompted.

### Step 1: Establish CDM Association

1.  Launch **Simple Companion Demo** on both devices.
2.  On **Device A**, tap **Associate with Remote Device** and select **Device
    B** from the chooser.
3.  On **Device B**, tap **Associate with Remote Device** and select **Device
    A** from the chooser.
4.  *(Ensure the devices are also paired in Android Bluetooth settings).*

### Step 2: Run the Cross-Device Auth Flow

1.  Launch **Sending Agent App** on **Device A**.
2.  Tap **Generate Auth QR Code**. A QR code and UUID will be displayed.
    *(Optional: Tap **Configure Masquerade** to test simulated source device profiles in ProtectedServiceDemo).*
3.  Launch **Receiving Agent App** on **Device B**.
4.  Tap **Scan** and scan the QR code from Device A (or manually enter the
    UUID).
5.  Launch **Protected Service Demo** on **Device B** (to observe the status).
6.  On **Receiving Agent App** (Device B), tap **Request Access to Protected
    Service**.
7.  Observe the status change to **SUCCESS** on **Protected Service Demo**
    (Device B) and the **Access Granted!** message on the agent app.

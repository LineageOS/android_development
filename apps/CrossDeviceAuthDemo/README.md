# AuthenticationPolicyManager Cross-Device Authentication Demo App

This app is designed to test and demonstrate the system-level cross-device authentication APIs in AuthenticationPolicyManager.

## How to Build and Install

1. **Build the APK**:
   From your workspace top directory, execute Soong:
   ```bash
   m CrossDeviceAuthDemo
   ```
2. **Installation**:
   Use the following script to install the app on two different devices:
   ```bash
   # Install and configure on Device A (Originator)
   ./development/apps/CrossDeviceAuthDemo/install_demo.sh -s <DEVICE_A_SERIAL>

   # Install and configure on Device B (Recipient)
   ./development/apps/CrossDeviceAuthDemo/install_demo.sh -s <DEVICE_B_SERIAL>
   ```
   *(The script queries your active `$TARGET_PRODUCT` so be sure to have lunch first!).*

   **Optional Reset**: If you want to clean up existing Bluetooth pairings and Companion associations before installing (recommended for testing), pass the `--reset-pairing` flag:
   ```bash
   ./development/apps/CrossDeviceAuthDemo/install_demo.sh -s <DEVICE_SERIAL> --reset-pairing
   ```

## How to Run the Demo

### Step 1: Setup Bluetooth Bond & CompanionDeviceManager Associations

1. **Prepare Device A (Originator)**: Ensure Bluetooth is active on Device A and its Bluetooth name contains the keyword `"cross"` (e.g. rename it to `"CrossDevice A"` in Android settings).
2. **Prepare Device B (Recipient)**: Ensure Bluetooth is active on Device B and its Bluetooth name contains the keyword `"cross"` (e.g. rename it to `"CrossDevice B"` in Android settings).
3. **Pair Devices A & B**: Open Bluetooth settings from one of the devices and pair the two devices before launching the app.
4. **Trigger Association on Device A (Originator)**: Launch the app on **Device A** and select the **Originator (Initiator)** tab. Tap **Associate with Verifier Device**.
5. **Filtered Chooser**: The companion device selector will automatically scan and filter results. Select Device B from the filtered list.
6. Once associated, repeat steps 4-5 on Device B to create the association in the reverse direction.

### Step 2: Generate and Send Token

1. Ensure **Device B** is on the **Recipient (Verifier)** tab.
2. Tap the **Send Cross-Device Auth Request** button on **Device A**.
3. Wait for the devices to exchange information:
   - Device B's UI connection status will update to **Connected to: Cross a** (or A's Bluetooth name).
   - The received UUID token will appear on Device B's UI.

### Step 3: Verify Request Token on Device B

1. On **Device B** (Recipient), tap the **Verify & Parse Authentication Request** button.
2. Observe the result on Device B!

### Step 4: Simulate other form factors

1. Flip the "Masquerade" toggle on **Device A** and configure it's settings to simulate a different type of device instead of using the actual run-time properties of Device A.'
2. Tap the **Send Cross-Device Auth Request** button on **Device A**.
3. Click verify & observe the result on **Device B**.

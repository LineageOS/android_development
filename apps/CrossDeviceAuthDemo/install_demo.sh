#!/bin/bash
#
# Copyright (C) 2026 The Android Open Source Project
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

set -e

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ANDROID_BUILD_TOP="${ANDROID_BUILD_TOP:-$(cd "${SCRIPT_DIR}/../../.." && pwd)}"

if [ ! -f "${ANDROID_BUILD_TOP}/build/envsetup.sh" ]; then
  echo "Error: Could not locate Android checkout root at ${ANDROID_BUILD_TOP}."
  echo "Please run this script from within the Android checkout, or set ANDROID_BUILD_TOP."
  exit 1
fi

# Automated Privileged Installation Script for CrossDeviceAuthDemo
# Usage: ./install_demo.sh [-s <device_serial>] [--reset-pairing]

SERIAL=""
RESET_PAIRING=false

while [[ $# -gt 0 ]]; do
  case $1 in
    -s)
      if [[ -z "$2" || "$2" == --* ]]; then
        echo "Error: -s requires a device serial number argument."
        exit 1
      fi
      SERIAL="-s $2"
      shift 2
      ;;
    --reset-pairing)
      RESET_PAIRING=true
      shift
      ;;
    *)
      echo "Usage: $0 [-s <device_serial>] [--reset-pairing]"
      exit 1
      ;;
  esac
done


echo "===================================================="
echo " Starting Privileged System Partition Installation"
echo "===================================================="

# Verify adb device connection
if [ -z "$SERIAL" ]; then
  DEV_COUNT=$(adb devices | grep -v "List" | grep "device" | wc -l)
  if [ "$DEV_COUNT" -eq 0 ]; then
    echo "Error: No connected USB adb devices found! Please connect your target device."
    exit 1
  elif [ "$DEV_COUNT" -gt 1 ]; then
    echo "Error: Multiple devices connected. Please specify a device serial using: $0 -s <serial>"
    adb devices
    exit 1
  fi
fi

# Step A: Verify and configure root remount privileges
echo "--> Acquiring root privileges..."
adb ${SERIAL} root
sleep 2

echo "--> Disabling partition integrity checks (disable-verity)..."
VERITY_STATUS=$(adb ${SERIAL} disable-verity)
echo "$VERITY_STATUS"

if echo "$VERITY_STATUS" | grep -qi "reboot"; then
  echo "--> Device reboot required to disable verity. Rebooting..."
  adb ${SERIAL} reboot
  echo "--> Waiting for device to reload recovery hooks (this may take 30-45 seconds)..."
  adb ${SERIAL} wait-for-device
  echo "--> Device reloaded. Re-acquiring root..."
  adb ${SERIAL} root
  sleep 3
fi

echo "--> Remounting system partitions as writable..."
adb ${SERIAL} remount
sleep 2

# Step B: Create target directory and push privileged APK
echo "--> Creating privileged partition directory /system/priv-app/CrossDeviceAuthDemo..."
adb ${SERIAL} shell mkdir -p /system/priv-app/CrossDeviceAuthDemo

# Resolve target product dynamically from environment or default to tokay
PRODUCT="${TARGET_PRODUCT:-tokay}"

echo "--> Pushing CrossDeviceAuthDemo APK for product: $PRODUCT..."
adb ${SERIAL} push "${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/system/priv-app/CrossDeviceAuthDemo/CrossDeviceAuthDemo.apk" /system/priv-app/CrossDeviceAuthDemo/CrossDeviceAuthDemo.apk

echo "--> Aligning system permissions (chmod 644)..."
adb ${SERIAL} shell chmod 644 /system/priv-app/CrossDeviceAuthDemo/CrossDeviceAuthDemo.apk

# Step C: Push privileged permissions allowlist XML
echo "--> Pushing privileged permissions allowlist XML..."
adb ${SERIAL} push "${SCRIPT_DIR}/privapp-permissions-crossdevice.xml" /system/etc/permissions/privapp-permissions-crossdevice.xml

echo "--> Aligning allowlist XML permissions (chmod 644)..."
adb ${SERIAL} shell chmod 644 /system/etc/permissions/privapp-permissions-crossdevice.xml

# Step D: Clean reboot to scan and parse the new privileged package
echo "--> Performing clean reboot to parse and register the new privileged package..."
adb ${SERIAL} reboot

echo "--> Waiting for the device to boot up cleanly..."
adb ${SERIAL} wait-for-device
while [ "$(adb ${SERIAL} shell getprop sys.boot_completed | tr -d '\r')" != "1" ]; do
  sleep 1
done
sleep 2

# Step E: Grant dangerous runtime and privileged platform permissions automatically post-boot
echo "--> Authorizing Bluetooth, Location and Message Delivery platform permissions..."
adb ${SERIAL} shell pm grant com.android.development.apps.crossdeviceauth.debug android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE"
adb ${SERIAL} shell pm grant com.android.development.apps.crossdeviceauth.debug android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN"
adb ${SERIAL} shell pm grant com.android.development.apps.crossdeviceauth.debug android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT"
adb ${SERIAL} shell pm grant com.android.development.apps.crossdeviceauth.debug android.permission.ACCESS_FINE_LOCATION || echo "Failed to grant ACCESS_FINE_LOCATION"

if [ "$RESET_PAIRING" = true ]; then
  echo "--> Resetting Bluetooth bonds and CDM associations..."
  adb ${SERIAL} root
  sleep 1
  if adb ${SERIAL} shell service check companiondevice | grep -q "Service companiondevice: found"; then
    adb ${SERIAL} shell cmd companiondevice disassociate-all 0 || echo "Failed to disassociate CDM"
  else
    echo "companiondevice service not found or not ready, skipping CDM reset"
  fi
  adb ${SERIAL} shell cmd bluetooth_manager factoryReset || echo "Failed to reset Bluetooth"
  sleep 2
  adb ${SERIAL} shell cmd bluetooth_manager enable || echo "Failed to enable Bluetooth"
fi

echo "===================================================="
echo " SUCCESS: Ported system installation completed successfully!"
echo "===================================================="

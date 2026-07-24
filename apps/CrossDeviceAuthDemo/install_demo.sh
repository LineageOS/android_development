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
#

set -e

SCRIPT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ANDROID_BUILD_TOP="${ANDROID_BUILD_TOP:-$(cd "${SCRIPT_DIR}/../../.." && pwd)}"

if [ ! -f "${ANDROID_BUILD_TOP}/build/envsetup.sh" ]; then
  echo "Error: Could not locate Android checkout root at ${ANDROID_BUILD_TOP}."
  echo "Please run this script from within the Android checkout, or set ANDROID_BUILD_TOP."
  exit 1
fi

# Automated Privileged Installation Script for CrossDeviceAuthDemo (4-APK Refactored)
# Usage: ./install_demo.sh -r <originator|verifier> [-s <device_serial>] [--reset-pairing]

SERIAL=""
RESET_PAIRING=false
ROLE=""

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
    -r|--role)
      if [[ -z "$2" || "$2" == --* ]]; then
        echo "Error: -r/--role requires an argument (originator or verifier)."
        exit 1
      fi
      ROLE="$2"
      if [[ "$ROLE" != "originator" && "$ROLE" != "verifier" ]]; then
        echo "Error: Invalid role '$ROLE'. Must be 'originator' or 'verifier'."
        exit 1
      fi
      shift 2
      ;;
    --reset-pairing)
      RESET_PAIRING=true
      shift
      ;;
    *)
      echo "Usage: $0 -r <originator|verifier> [-s <device_serial>] [--reset-pairing]"
      exit 1
      ;;
  esac
done

if [ -z "$ROLE" ]; then
  echo "Error: Device role is required."
  echo "Usage: $0 -r <originator|verifier> [-s <device_serial>] [--reset-pairing]"
  exit 1
fi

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

# Resolve target product dynamically from environment or default to tokay
PRODUCT="${TARGET_PRODUCT:-tokay}"

sync_normal_apk() {
  local module="$1"
  local sys_path="$2"
  local normal_apk="${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/${sys_path}/${module}/${module}.apk"
  local intermediate_apk="${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/obj/APPS/${module}_intermediates/package.apk"

  if [ -f "$intermediate_apk" ]; then
    if [ ! -f "$normal_apk" ] || [ "$intermediate_apk" -nt "$normal_apk" ]; then
      mkdir -p "$(dirname "$normal_apk")"
      cp -f "$intermediate_apk" "$normal_apk"
    fi
  fi
  echo "$normal_apk"
}

PROTECTED_APK=$(sync_normal_apk "ProtectedServiceDemo" "system/priv-app")
COMPANION_APK=$(sync_normal_apk "SimpleCompanionDemo" "system/priv-app")
ORIGINATOR_APK=$(sync_normal_apk "SendingAgentAppDemo" "system/app")
VERIFIER_APK=$(sync_normal_apk "ReceivingAgentAppDemo" "system/app")

for apk in "$PROTECTED_APK" "$COMPANION_APK"; do
  if [ ! -f "$apk" ]; then
    echo "Error: Required APK not found at $apk"
    echo "Please build the demo apps first using: m ProtectedServiceDemo SendingAgentAppDemo ReceivingAgentAppDemo SimpleCompanionDemo"
    exit 1
  fi
done

# Step B: Install Privileged APKs to /system/priv-app/
echo "--> Installing ProtectedServiceDemo to /system/priv-app/..."
adb ${SERIAL} shell mkdir -p /system/priv-app/ProtectedServiceDemo
adb ${SERIAL} push "${PROTECTED_APK}" /system/priv-app/ProtectedServiceDemo/ProtectedServiceDemo.apk
adb ${SERIAL} shell chmod 644 /system/priv-app/ProtectedServiceDemo/ProtectedServiceDemo.apk

echo "--> Installing SimpleCompanionDemo to /system/priv-app/..."
adb ${SERIAL} shell mkdir -p /system/priv-app/SimpleCompanionDemo
adb ${SERIAL} push "${COMPANION_APK}" /system/priv-app/SimpleCompanionDemo/SimpleCompanionDemo.apk
adb ${SERIAL} shell chmod 644 /system/priv-app/SimpleCompanionDemo/SimpleCompanionDemo.apk

# Step C: Push privileged permissions allowlist XML
echo "--> Pushing privileged permissions allowlist XML..."
adb ${SERIAL} push "${SCRIPT_DIR}/privapp-permissions-crossdevice.xml" /system/etc/permissions/privapp-permissions-crossdevice.xml
adb ${SERIAL} shell chmod 644 /system/etc/permissions/privapp-permissions-crossdevice.xml

# Step D: Clean reboot to parse and register the new privileged packages
echo "--> Performing clean reboot to parse and register the new privileged packages..."
adb ${SERIAL} reboot

echo "--> Waiting for the device to boot up cleanly..."
sleep 5
TARGET_ADDR=$(echo "${SERIAL}" | sed 's/-s //g' | xargs)
if [[ "$TARGET_ADDR" == *:* ]]; then
  echo "--> Reconnecting TCP ADB to ${TARGET_ADDR}..."
  while ! adb connect "${TARGET_ADDR}" | grep -qi "connected"; do
    sleep 2
  done
fi

adb ${SERIAL} wait-for-device
while [ "$(adb ${SERIAL} shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != "1" ]; do
  if [[ "$TARGET_ADDR" == *:* ]]; then
    adb connect "${TARGET_ADDR}" >/dev/null 2>&1 || true
  fi
  sleep 2
done
sleep 5

# Step E: Install the Agent App based on Role
if [ "$ROLE" = "originator" ]; then
  if [ ! -f "$ORIGINATOR_APK" ]; then
    echo "Error: SendingAgentAppDemo APK not found at $ORIGINATOR_APK"
    echo "Please build with: m SendingAgentAppDemo"
    exit 1
  fi
  echo "--> Installing SendingAgentAppDemo (Source)..."
  until adb ${SERIAL} install -r -d -t -g "${ORIGINATOR_APK}"; do
    sleep 2
  done
elif [ "$ROLE" = "verifier" ]; then
  if [ ! -f "$VERIFIER_APK" ]; then
    echo "Error: ReceivingAgentAppDemo APK not found at $VERIFIER_APK"
    echo "Please build with: m ReceivingAgentAppDemo"
    exit 1
  fi
  echo "--> Installing ReceivingAgentAppDemo (Target)..."
  until adb ${SERIAL} install -r -d -t -g "${VERIFIER_APK}"; do
    sleep 2
  done
fi

# Step F: Grant dangerous runtime permissions post-boot
echo "--> Authorizing Bluetooth and Location permissions..."

# Packages to grant permissions to
PROTECTED_SERVICE="com.android.development.apps.crossdevice.demo.protectedservice"
COMPANION="com.android.development.apps.crossdevice.demo.samplecompanion"

# Grant to Companion
adb ${SERIAL} shell pm grant ${COMPANION} android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE to Companion"
adb ${SERIAL} shell pm grant ${COMPANION} android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Companion"
adb ${SERIAL} shell pm grant ${COMPANION} android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Companion"

# Grant to Agents
if [ "$ROLE" = "originator" ]; then
  AGENT="com.android.development.apps.crossdevice.demo.agentsource"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE to Agent"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Agent"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Agent"
elif [ "$ROLE" = "verifier" ]; then
  AGENT="com.android.development.apps.crossdevice.demo.agenttarget"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE to Agent"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Agent"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Agent"
  adb ${SERIAL} shell pm grant ${AGENT} android.permission.CAMERA || echo "Failed to grant CAMERA to Agent"
fi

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
echo " SUCCESS: Ported system installation completed successfully! (Role: $ROLE)"
echo "===================================================="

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
# Usage: ./install_demo.sh -r <originator|verifier> [-s <device_serial>]
#                          [--user <user_id>] [--reset-pairing] [--workprofile]

SERIAL=""
RESET_PAIRING=false
WORKPROFILE=false
ROLE=""
TARGET_USER=0
USER_EXPLICIT=false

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
    --user)
      if [[ -z "$2" || "$2" == --* ]]; then
        echo "Error: --user requires a user ID argument."
        exit 1
      fi
      if ! [[ "$2" =~ ^[0-9]+$ ]]; then
        echo "Error: --user requires an integer user ID, got '$2'."
        exit 1
      fi
      TARGET_USER="$2"
      USER_EXPLICIT=true
      shift 2
      ;;
    --reset-pairing)
      RESET_PAIRING=true
      shift
      ;;
    --workprofile)
      WORKPROFILE=true
      shift
      ;;
    *)
      echo "Usage: $0 -r <originator|verifier> [-s <device_serial>] [--user <user_id>]" \
           "[--reset-pairing] [--workprofile]"
      exit 1
      ;;
  esac
done

if [ -z "$ROLE" ]; then
  echo "Error: Device role is required."
  echo "Usage: $0 -r <originator|verifier> [-s <device_serial>] [--user <user_id>]" \
       "[--reset-pairing] [--workprofile]"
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

if [ "$USER_EXPLICIT" = true ]; then
  echo "--> Validating user ${TARGET_USER} exists on device..."
  if ! adb ${SERIAL} shell pm list users 2>/dev/null | grep -q -E "UserInfo\{${TARGET_USER}:"; then
    echo "Error: User '${TARGET_USER}' does not exist on device."
    exit 1
  fi
  echo "--> User ${TARGET_USER} verified."
fi

# Step A: Verify and configure root remount privileges
echo "--> Acquiring root privileges..."
adb ${SERIAL} root
sleep 2

echo "--> Disabling partition integrity checks (disable-verity)..."
VERITY_STATUS=$(adb ${SERIAL} disable-verity 2>&1 || true)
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

find_testdpc_apk() {
  if [ -n "$TESTDPC_APK" ] && [ -f "$TESTDPC_APK" ]; then
    echo "$TESTDPC_APK"
    return 0
  fi
  if [ -n "$TESTDPC_APK_PATH" ] && [ -f "$TESTDPC_APK_PATH" ]; then
    echo "$TESTDPC_APK_PATH"
    return 0
  fi

  local synced_apk
  synced_apk=$(sync_normal_apk "TestDPC" "system/app" 2>/dev/null || true)
  if [ -n "$synced_apk" ] && [ -f "$synced_apk" ]; then
    echo "$synced_apk"
    return 0
  fi

  synced_apk=$(sync_normal_apk "TestDpc" "system/app" 2>/dev/null || true)
  if [ -n "$synced_apk" ] && [ -f "$synced_apk" ]; then
    echo "$synced_apk"
    return 0
  fi

  local candidates=(
    "${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/system/app/TestDPC/TestDPC.apk"
    "${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/data/app/TestDPC/TestDPC.apk"
    "${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/testcases/TestDPC/TestDPC.apk"
    "${SCRIPT_DIR}/TestDPC.apk"
    "${SCRIPT_DIR}/testdpc.apk"
    "${ANDROID_BUILD_TOP}/TestDPC.apk"
    "${ANDROID_BUILD_TOP}/testdpc.apk"
  )

  for candidate in "${candidates[@]}"; do
    if [ -f "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done

  local testcases_apk
  testcases_apk=$(ls "${ANDROID_BUILD_TOP}/out/target/product/${PRODUCT}/testcases/TestDPC/"*"/TestDPC.apk" 2>/dev/null | head -n 1 || true)
  if [ -n "$testcases_apk" ] && [ -f "$testcases_apk" ]; then
    echo "$testcases_apk"
    return 0
  fi

  # If not found locally, attempt to download latest release from GitHub
  local target_apk="${SCRIPT_DIR}/TestDPC.apk"
  echo "--> TestDPC APK not found locally. Fetching latest release from GitHub..." >&2
  local download_url
  download_url=$(curl -sL "https://api.github.com/repos/googlesamples/android-testdpc/releases/latest" 2>/dev/null | grep -o 'https://github.com/googlesamples/android-testdpc/releases/download/[^"]*\.apk' | head -n 1 || true)
  if [ -z "$download_url" ]; then
    download_url="https://github.com/googlesamples/android-testdpc/releases/download/v9.0.12/TestDPC_9.0.12.apk"
  fi

  if command -v curl >/dev/null 2>&1; then
    if curl -L --fail -o "$target_apk" "$download_url" 2>/dev/null; then
      echo "$target_apk"
      return 0
    fi
  elif command -v wget >/dev/null 2>&1; then
    if wget -O "$target_apk" "$download_url" 2>/dev/null; then
      echo "$target_apk"
      return 0
    fi
  fi

  return 1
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

TESTDPC_APK_FILE=""
if [ "$WORKPROFILE" = true ]; then
  TESTDPC_APK_FILE=$(find_testdpc_apk || true)
  if [ -z "$TESTDPC_APK_FILE" ] || [ ! -f "$TESTDPC_APK_FILE" ]; then
    if ! adb ${SERIAL} shell pm path com.afwsamples.testdpc >/dev/null 2>&1; then
      echo "Error: TestDPC APK not found."
      echo "Please build TestDPC (e.g. m TestDPC) or set TESTDPC_APK=/path/to/TestDPC.apk" \
           "or place TestDPC.apk in ${SCRIPT_DIR}."
      exit 1
    fi
  fi
fi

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

# Step E: Install the Agent App based on Role (and configure work profile if --workprofile)
PARENT_USER=0
WORK_USER_ID=""

if [ "$WORKPROFILE" = true ]; then
  echo "--> Work profile mode enabled. Setting up Work Profile and TestDPC..."

  if [ "$USER_EXPLICIT" = true ]; then
    PARENT_USER="${TARGET_USER}"
  else
    # Detect parent user (human user on standard or HSUM devices)
    PARENT_USER=$(adb ${SERIAL} shell am get-current-user 2>/dev/null | tr -d '\r\n')
    if [ -z "$PARENT_USER" ] || ! [[ "$PARENT_USER" =~ ^[0-9]+$ ]]; then
      PARENT_USER=$(adb ${SERIAL} shell cmd user get-main-user 2>/dev/null | \
        grep -E "^[0-9]+$" | tr -d '\r\n')
    fi
    if [ -z "$PARENT_USER" ] || ! [[ "$PARENT_USER" =~ ^[0-9]+$ ]]; then
      PARENT_USER=0
    fi
  fi
  echo "--> Target parent user ID: ${PARENT_USER}"

  # Install TestDPC app to parent profile
  if [ -n "$TESTDPC_APK_FILE" ] && [ -f "$TESTDPC_APK_FILE" ]; then
    echo "--> Installing TestDPC to personal profile (user ${PARENT_USER})..."
    until adb ${SERIAL} install -r -d -t -g --user "${PARENT_USER}" "${TESTDPC_APK_FILE}" 2>/dev/null || adb ${SERIAL} install -r -d -t -g "${TESTDPC_APK_FILE}"; do
      sleep 2
    done
  fi

  # Check if a work profile user already exists for parent user
  echo "--> Checking for existing work profile..."
  USER_LIST_V=$(adb ${SERIAL} shell cmd user list -v 2>/dev/null || true)
  if [ -n "$USER_LIST_V" ]; then
    WORK_USER_ID=$(echo "$USER_LIST_V" | grep -E "type=(android\.os\.usertype\.)?profile\.MANAGED" | grep "parentId=${PARENT_USER}" | sed -n 's/.*id=\([0-9]*\).*/\1/p' | head -n 1 | tr -d '\r\n')
    if [ -z "$WORK_USER_ID" ]; then
      WORK_USER_ID=$(echo "$USER_LIST_V" | grep -E "type=(android\.os\.usertype\.)?profile\.MANAGED" | sed -n 's/.*id=\([0-9]*\).*/\1/p' | head -n 1 | tr -d '\r\n')
    fi
  fi

  if [ -z "$WORK_USER_ID" ]; then
    WORK_USER_ID=$(adb ${SERIAL} shell dumpsys user 2>/dev/null | grep -E "Type: android\.os\.usertype\.profile\.MANAGED" -B 2 | grep -oE "UserInfo\{[0-9]+" | tr -d "UserInfo{" | head -n 1 | tr -d '\r\n')
  fi

  if [ -z "$WORK_USER_ID" ]; then
    WORK_USER_ID=$(adb ${SERIAL} shell pm list users 2>/dev/null | grep -i "Work" | sed -n 's/.*UserInfo{\([0-9]*\):.*/\1/p' | head -n 1 | tr -d '\r\n')
  fi

  # Create work profile if it does not exist
  if [ -z "$WORK_USER_ID" ]; then
    echo "--> Creating managed work profile under parent user ${PARENT_USER}..."
    CREATE_OUTPUT=$(adb ${SERIAL} shell pm create-user --profileOf "${PARENT_USER}" --managed "Work Profile" 2>&1 || true)
    echo "$CREATE_OUTPUT"
    if echo "$CREATE_OUTPUT" | grep -qi "Success: created user id"; then
      WORK_USER_ID=$(echo "$CREATE_OUTPUT" | sed -n 's/.*Success: created user id \([0-9]*\).*/\1/p' | tr -d '\r\n')
    else
      WORK_USER_ID=$(adb ${SERIAL} shell cmd user list -v 2>/dev/null | grep -E "type=(android\.os\.usertype\.)?profile\.MANAGED" | sed -n 's/.*id=\([0-9]*\).*/\1/p' | head -n 1 | tr -d '\r\n')
    fi
  else
    echo "--> Found existing work profile user: ${WORK_USER_ID}"
  fi

  if [ -z "$WORK_USER_ID" ]; then
    echo "Error: Failed to create or locate work profile user."
    exit 1
  fi
  echo "--> Work profile user ID: ${WORK_USER_ID}"

  # Start work profile user
  echo "--> Starting work profile user ${WORK_USER_ID}..."
  adb ${SERIAL} shell am start-user -w "${WORK_USER_ID}" || true

  # Install/enable TestDPC in work profile
  echo "--> Ensuring TestDPC is installed in work profile (user ${WORK_USER_ID})..."
  if [ -n "$TESTDPC_APK_FILE" ] && [ -f "$TESTDPC_APK_FILE" ]; then
    adb ${SERIAL} install -r -d -t -g --user "${WORK_USER_ID}" "${TESTDPC_APK_FILE}" 2>/dev/null || \
    adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.afwsamples.testdpc || true
  else
    adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.afwsamples.testdpc || true
  fi

  # Set profile owner to TestDPC
  echo "--> Setting TestDPC as profile owner for work profile (user ${WORK_USER_ID})..."
  SET_PO_OUTPUT=$(adb ${SERIAL} shell dpm set-profile-owner --user "${WORK_USER_ID}" com.afwsamples.testdpc/.DeviceAdminReceiver 2>&1 || true)
  echo "$SET_PO_OUTPUT"
  if echo "$SET_PO_OUTPUT" | grep -qi "error"; then
    adb ${SERIAL} shell dpm set-profile-owner --user "${WORK_USER_ID}" com.afwsamples.testdpc/com.afwsamples.testdpc.DeviceAdminReceiver 2>&1 || true
  fi

  # Skip manual setup steps via ADB
  echo "--> Skipping manual setup steps via adb..."
  adb ${SERIAL} shell settings put global device_provisioned 1 || true
  adb ${SERIAL} shell settings put global setup_wizard_has_run 1 || true
  adb ${SERIAL} shell settings put secure --user "${PARENT_USER}" user_setup_complete 1 || true
  adb ${SERIAL} shell settings put secure --user "${WORK_USER_ID}" user_setup_complete 1 || true
  adb ${SERIAL} shell settings put secure --user "${WORK_USER_ID}" tv_user_setup_complete 1 2>/dev/null || true
  adb ${SERIAL} shell settings put secure --user "${WORK_USER_ID}" android.car.KEY_USER_TOS_ACCEPTED 2 2>/dev/null || true
  adb ${SERIAL} shell am start -a com.android.setupwizard.FOUR_CORNER_EXIT 2>/dev/null || true
  adb ${SERIAL} shell am start --user "${WORK_USER_ID}" -a com.android.setupwizard.FOUR_CORNER_EXIT 2>/dev/null || true
  adb ${SERIAL} shell cmd user set-quiet-mode "${WORK_USER_ID}" false 2>/dev/null || true
  adb ${SERIAL} shell wm dismiss-keyguard 2>/dev/null || true

  # Ensure privileged demo apps are active in the work profile
  echo "--> Ensuring privileged demo apps are installed in work profile..."
  adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.android.development.apps.crossdevice.demo.protectedservice || true
  adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.android.development.apps.crossdevice.demo.samplecompanion || true

  # Install Agent app in both personal and work profiles
  if [ "$ROLE" = "originator" ]; then
    if [ ! -f "$ORIGINATOR_APK" ]; then
      echo "Error: SendingAgentAppDemo APK not found at $ORIGINATOR_APK"
      echo "Please build with: m SendingAgentAppDemo"
      exit 1
    fi
    echo "--> Installing SendingAgentAppDemo (Source) in personal profile (user ${PARENT_USER})..."
    until adb ${SERIAL} install -r -d -t -g --user "${PARENT_USER}" "${ORIGINATOR_APK}" 2>/dev/null || adb ${SERIAL} install -r -d -t -g "${ORIGINATOR_APK}"; do
      sleep 2
    done
    echo "--> Installing SendingAgentAppDemo (Source) in work profile (user ${WORK_USER_ID})..."
    adb ${SERIAL} install -r -d -t -g --user "${WORK_USER_ID}" "${ORIGINATOR_APK}" 2>/dev/null || \
    adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.android.development.apps.crossdevice.demo.agentsource
  elif [ "$ROLE" = "verifier" ]; then
    if [ ! -f "$VERIFIER_APK" ]; then
      echo "Error: ReceivingAgentAppDemo APK not found at $VERIFIER_APK"
      echo "Please build with: m ReceivingAgentAppDemo"
      exit 1
    fi
    echo "--> Installing ReceivingAgentAppDemo (Target) in personal profile (user ${PARENT_USER})..."
    until adb ${SERIAL} install -r -d -t -g --user "${PARENT_USER}" "${VERIFIER_APK}" 2>/dev/null || adb ${SERIAL} install -r -d -t -g "${VERIFIER_APK}"; do
      sleep 2
    done
    echo "--> Installing ReceivingAgentAppDemo (Target) in work profile (user ${WORK_USER_ID})..."
    adb ${SERIAL} install -r -d -t -g --user "${WORK_USER_ID}" "${VERIFIER_APK}" 2>/dev/null || \
    adb ${SERIAL} shell pm install-existing --user "${WORK_USER_ID}" com.android.development.apps.crossdevice.demo.agenttarget
  fi

else
  # Arbitrary user mode (target user: ${TARGET_USER})
  if [ "${TARGET_USER}" -ne 0 ]; then
    echo "--> Starting user ${TARGET_USER}..."
    adb ${SERIAL} shell am start-user -w "${TARGET_USER}" || true
    adb ${SERIAL} shell settings put secure --user "${TARGET_USER}" user_setup_complete 1 || true
    adb ${SERIAL} shell am start --user "${TARGET_USER}" -a com.android.setupwizard.FOUR_CORNER_EXIT \
      2>/dev/null || true
    adb ${SERIAL} shell wm dismiss-keyguard 2>/dev/null || true
  fi

  echo "--> Ensuring privileged demo apps are installed for user ${TARGET_USER}..."
  adb ${SERIAL} shell pm install-existing --user "${TARGET_USER}" \
    com.android.development.apps.crossdevice.demo.protectedservice || true
  adb ${SERIAL} shell pm install-existing --user "${TARGET_USER}" \
    com.android.development.apps.crossdevice.demo.samplecompanion || true

  if [ "$ROLE" = "originator" ]; then
    if [ ! -f "$ORIGINATOR_APK" ]; then
      echo "Error: SendingAgentAppDemo APK not found at $ORIGINATOR_APK"
      echo "Please build with: m SendingAgentAppDemo"
      exit 1
    fi
    echo "--> Installing SendingAgentAppDemo (Source) for user ${TARGET_USER}..."
    until adb ${SERIAL} install -r -d -t -g --user "${TARGET_USER}" "${ORIGINATOR_APK}" \
      2>/dev/null || adb ${SERIAL} install -r -d -t -g "${ORIGINATOR_APK}"; do
      sleep 2
    done
    adb ${SERIAL} shell pm install-existing --user "${TARGET_USER}" \
      com.android.development.apps.crossdevice.demo.agentsource || true
  elif [ "$ROLE" = "verifier" ]; then
    if [ ! -f "$VERIFIER_APK" ]; then
      echo "Error: ReceivingAgentAppDemo APK not found at $VERIFIER_APK"
      echo "Please build with: m ReceivingAgentAppDemo"
      exit 1
    fi
    echo "--> Installing ReceivingAgentAppDemo (Target) for user ${TARGET_USER}..."
    until adb ${SERIAL} install -r -d -t -g --user "${TARGET_USER}" "${VERIFIER_APK}" \
      2>/dev/null || adb ${SERIAL} install -r -d -t -g "${VERIFIER_APK}"; do
      sleep 2
    done
    adb ${SERIAL} shell pm install-existing --user "${TARGET_USER}" \
      com.android.development.apps.crossdevice.demo.agenttarget || true
  fi
fi

# Step F: Grant dangerous runtime permissions post-boot
echo "--> Authorizing Bluetooth and Location permissions..."

# Packages to grant permissions to
PROTECTED_SERVICE="com.android.development.apps.crossdevice.demo.protectedservice"
COMPANION="com.android.development.apps.crossdevice.demo.samplecompanion"

if [ "$WORKPROFILE" = true ]; then
  TARGET_USERS=("${PARENT_USER}" "${WORK_USER_ID}")
  for u in "${TARGET_USERS[@]}"; do
    echo "--> Granting permissions for user ${u}..."
    adb ${SERIAL} shell pm grant --user "$u" ${COMPANION} android.permission.BLUETOOTH_ADVERTISE \
      || echo "Failed to grant BLUETOOTH_ADVERTISE (user $u)"
    adb ${SERIAL} shell pm grant --user "$u" ${COMPANION} android.permission.BLUETOOTH_SCAN \
      || echo "Failed to grant BLUETOOTH_SCAN (user $u)"
    adb ${SERIAL} shell pm grant --user "$u" ${COMPANION} android.permission.BLUETOOTH_CONNECT \
      || echo "Failed to grant BLUETOOTH_CONNECT (user $u)"

    if [ "$ROLE" = "originator" ]; then
      AGENT="com.android.development.apps.crossdevice.demo.agentsource"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_ADVERTISE \
        || echo "Failed to grant BLUETOOTH_ADVERTISE (user $u)"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_SCAN \
        || echo "Failed to grant BLUETOOTH_SCAN (user $u)"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_CONNECT \
        || echo "Failed to grant BLUETOOTH_CONNECT (user $u)"
    elif [ "$ROLE" = "verifier" ]; then
      AGENT="com.android.development.apps.crossdevice.demo.agenttarget"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_ADVERTISE \
        || echo "Failed to grant BLUETOOTH_ADVERTISE (user $u)"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_SCAN \
        || echo "Failed to grant BLUETOOTH_SCAN (user $u)"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.BLUETOOTH_CONNECT \
        || echo "Failed to grant BLUETOOTH_CONNECT (user $u)"
      adb ${SERIAL} shell pm grant --user "$u" ${AGENT} android.permission.CAMERA \
        || echo "Failed to grant CAMERA (user $u)"
    fi
  done
else
  echo "--> Granting permissions for user ${TARGET_USER}..."
  adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${COMPANION} \
    android.permission.BLUETOOTH_ADVERTISE || \
    echo "Failed to grant BLUETOOTH_ADVERTISE to Companion"
  adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${COMPANION} \
    android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Companion"
  adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${COMPANION} \
    android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Companion"

  # Grant to Agents
  if [ "$ROLE" = "originator" ]; then
    AGENT="com.android.development.apps.crossdevice.demo.agentsource"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE to Agent"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Agent"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Agent"
  elif [ "$ROLE" = "verifier" ]; then
    AGENT="com.android.development.apps.crossdevice.demo.agenttarget"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_ADVERTISE || echo "Failed to grant BLUETOOTH_ADVERTISE to Agent"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_SCAN || echo "Failed to grant BLUETOOTH_SCAN to Agent"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.BLUETOOTH_CONNECT || echo "Failed to grant BLUETOOTH_CONNECT to Agent"
    adb ${SERIAL} shell pm grant --user "${TARGET_USER}" ${AGENT} \
      android.permission.CAMERA || echo "Failed to grant CAMERA to Agent"
  fi
fi

if [ "$RESET_PAIRING" = true ]; then
  echo "--> Resetting Bluetooth bonds and CDM associations..."
  adb ${SERIAL} root
  sleep 1
  if adb ${SERIAL} shell service check companiondevice | grep -q "Service companiondevice: found"; then
    if [ "$WORKPROFILE" = true ]; then
      adb ${SERIAL} shell cmd companiondevice disassociate-all "${PARENT_USER}" || \
        echo "Failed to disassociate CDM for user ${PARENT_USER}"
      adb ${SERIAL} shell cmd companiondevice disassociate-all "${WORK_USER_ID}" || \
        echo "Failed to disassociate CDM for user ${WORK_USER_ID}"
    else
      adb ${SERIAL} shell cmd companiondevice disassociate-all "${TARGET_USER}" || \
        echo "Failed to disassociate CDM for user ${TARGET_USER}"
    fi
  else
    echo "companiondevice service not found or not ready, skipping CDM reset"
  fi
  adb ${SERIAL} shell cmd bluetooth_manager factoryReset || echo "Failed to reset Bluetooth"
  sleep 2
  adb ${SERIAL} shell cmd bluetooth_manager enable || echo "Failed to enable Bluetooth"
fi

echo "===================================================="
if [ "$WORKPROFILE" = true ]; then
  echo " SUCCESS: Work profile installation completed successfully!" \
       "(Role: $ROLE, Users: ${PARENT_USER}, ${WORK_USER_ID})"
else
  echo " SUCCESS: Installation completed successfully! (Role: $ROLE, User: ${TARGET_USER})"
fi
echo "===================================================="

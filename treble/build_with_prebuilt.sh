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

if [ "$#" -ne 2 ]; then
    echo "Usage: $0 <artifacts_dir> <target_name>"
    exit 1
fi

ARTIFACTS_DIR="$1"
TARGET_NAME="$2"

PREBUILTS_DIR="development/treble/prebuilts"
mkdir -p "$PREBUILTS_DIR"

# Find target files zip
TARGET_FILES_ZIP=$(find "$ARTIFACTS_DIR" -name "${TARGET_NAME}-target_files-*.zip" | head -n 1)
if [ -z "$TARGET_FILES_ZIP" ]; then
    echo "Error: Could not find ${TARGET_NAME}-target_files-*.zip in $ARTIFACTS_DIR"
    exit 1
fi

# Extract system.img and system_ext.img
echo "Extracting system.img and system_ext.img from $TARGET_FILES_ZIP..."
unzip -o "$TARGET_FILES_ZIP" "IMAGES/system.img" "IMAGES/system_ext.img" -d "$PREBUILTS_DIR"

# Move them to the root of PREBUILTS_DIR
mv "$PREBUILTS_DIR/IMAGES/system.img" "$PREBUILTS_DIR/system.img"
mv "$PREBUILTS_DIR/IMAGES/system_ext.img" "$PREBUILTS_DIR/system_ext.img"
rmdir "$PREBUILTS_DIR/IMAGES"

# Find dexpreopt_tools.zip
DEXPREOPT_TOOLS_ZIP="$ARTIFACTS_DIR/dexpreopt_tools.zip"
if [ ! -f "$DEXPREOPT_TOOLS_ZIP" ]; then
    echo "Error: Could not find dexpreopt_tools.zip in $ARTIFACTS_DIR"
    exit 1
fi

# Extract dex2oatd64
echo "Extracting dex2oatd64 from $DEXPREOPT_TOOLS_ZIP..."
unzip -o "$DEXPREOPT_TOOLS_ZIP" "dex2oatd64" -d "$PREBUILTS_DIR"

# Create Android.bp
echo "Creating Android.bp in $PREBUILTS_DIR..."
cat <<EOF > "$PREBUILTS_DIR/Android.bp"
android_filesystem_prebuilt {
    name: "${TARGET_NAME}_system_prebuilt",
    src: "system.img",
    partition_name: "system",
    type: "erofs",
}

android_filesystem_prebuilt {
    name: "${TARGET_NAME}_system_ext_prebuilt",
    src: "system_ext.img",
    partition_name: "system_ext",
    type: "erofs",
}

cc_prebuilt_binary {
    name: "${TARGET_NAME}_dex2oat_prebuilt",
    device_supported: false,
    host_supported: true,
    arch: {
        x86_64: {
            srcs: ["dex2oatd64"],
        },
    },
}
EOF

# Run build
echo "Running build..."
export USE_BUILD_TIME_DEXOPT=true
export PRODUCT_SYSTEM_PREBUILT_MODULE="${TARGET_NAME}_system_prebuilt"
export PRODUCT_SYSTEM_EXT_PREBUILT_MODULE="${TARGET_NAME}_system_ext_prebuilt"
export PRODUCT_DEX2OAT_PREBUILT_MODULE="${TARGET_NAME}_dex2oat_prebuilt"

build/soong/soong_ui.bash --make-mode TARGET_PRODUCT="${TARGET_NAME}" TARGET_RELEASE=trunk_staging TARGET_BUILD_VARIANT=userdebug droid dist

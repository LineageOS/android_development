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

# This script prepares prebuilt system, system_ext, and dex2oat artifacts
# for a custom Android build.

set -e

err() {
  echo "[$(date +'%Y-%m-%dT%H:%M:%S%z')]: $*" >&2
}

ARTIFACTS_DIR="$1"
TARGET_NAME="$2"
PREBUILTS_DIR="development/treble/prebuilts"

echo "Creating prebuilts directory: $PREBUILTS_DIR"
mkdir -p "$PREBUILTS_DIR"

# Find target files zip
echo "Searching for target files in: $ARTIFACTS_DIR"
TARGET_FILES_ZIP=$(find "$ARTIFACTS_DIR" -name "${TARGET_NAME}-target_files-*.zip" | head -n 1)
if [ -z "$TARGET_FILES_ZIP" ]; then
    err "Error: Could not find ${TARGET_NAME}-target_files-*.zip in $ARTIFACTS_DIR"
    exit 1
fi
echo "Found target files: $TARGET_FILES_ZIP"

# Extract system.img and system_ext.img
echo "Extracting system.img and system_ext.img from $TARGET_FILES_ZIP..."
unzip -o "$TARGET_FILES_ZIP" "IMAGES/system.img" "IMAGES/system_ext.img" -d "$PREBUILTS_DIR"

# Move them to the root of PREBUILTS_DIR
echo "Moving extracted images..."
mv "$PREBUILTS_DIR/IMAGES/system.img" "$PREBUILTS_DIR/system.img"
mv "$PREBUILTS_DIR/IMAGES/system_ext.img" "$PREBUILTS_DIR/system_ext.img"
rmdir "$PREBUILTS_DIR/IMAGES"

# Function to determine filesystem type
get_fs_type() {
    local img_file="$1"
    local file_output

    local erofs_magic
    erofs_magic=$(od -An -t x4 -j 1024 -N 4 "$img_file" | tr -d '[:space:]' 2>/dev/null)

    if [[ "$erofs_magic" == "e0f5e1e2" ]]; then
        echo "erofs"
        return
    fi

    local ext4_magic
    ext4_magic=$(od -An -t x2 -j 1080 -N 2 "$img_file" | tr -d '[:space:]' 2>/dev/null)

    if [[ "$ext4_magic" == "ef53" ]]; then
        echo "ext4"
        return
    fi

    echo "unknown"
}

# Determine filesystem types
SYSTEM_IMG_PATH="$PREBUILTS_DIR/system.img"
SYSTEM_EXT_IMG_PATH="$PREBUILTS_DIR/system_ext.img"

SYSTEM_IMG_TYPE=$(get_fs_type "$SYSTEM_IMG_PATH")
if [ "$SYSTEM_IMG_TYPE" = "unknown" ]; then
    err "Error: Unsupported filesystem type for system.img. Must be erofs or ext4."
    exit 1
fi
echo "Detected system.img type: $SYSTEM_IMG_TYPE"

SYSTEM_EXT_IMG_TYPE=$(get_fs_type "$SYSTEM_EXT_IMG_PATH")
if [ "$SYSTEM_EXT_IMG_TYPE" = "unknown" ]; then
    err "Error: Unsupported filesystem type for system_ext.img. Must be erofs or ext4."
    exit 1
fi
echo "Detected system_ext.img type: $SYSTEM_EXT_IMG_TYPE"

DEXPREOPT_TOOLS_ZIP="$ARTIFACTS_DIR/dexpreopt_tools.zip"
if [ ! -f "$DEXPREOPT_TOOLS_ZIP" ]; then
    err "Error: Could not find dexpreopt_tools.zip in $ARTIFACTS_DIR"
    exit 1
fi
echo "Found dexpreopt tools: $DEXPREOPT_TOOLS_ZIP"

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
    type: "${SYSTEM_IMG_TYPE}",
}

android_filesystem_prebuilt {
    name: "${TARGET_NAME}_system_ext_prebuilt",
    src: "system_ext.img",
    partition_name: "system_ext",
    type: "${SYSTEM_EXT_IMG_TYPE}",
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

echo "Prebuilt artifact preparation complete."
echo "The following modules are defined in $PREBUILTS_DIR/Android.bp:"
echo "  - ${TARGET_NAME}_system_prebuilt (type: ${SYSTEM_IMG_TYPE})"
echo "  - ${TARGET_NAME}_system_ext_prebuilt (type: ${SYSTEM_EXT_IMG_TYPE})"
echo "  - ${TARGET_NAME}_dex2oat_prebuilt"
echo "To use these in the build, set the following environment variables:"
echo "  export USE_BUILD_TIME_DEXOPT=true"
echo "  export PRODUCT_SYSTEM_PREBUILT_MODULE=${TARGET_NAME}_system_prebuilt"
echo "  export PRODUCT_SYSTEM_EXT_PREBUILT_MODULE=${TARGET_NAME}_system_ext_prebuilt"
echo "  export PRODUCT_DEX2OAT_PREBUILT_MODULE=${TARGET_NAME}_dex2oat_prebuilt"


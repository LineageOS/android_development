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

# Call the preparation script
development/treble/prepare_prebuilt_system_images.sh "$ARTIFACTS_DIR" "$TARGET_NAME"

# Run build
echo "Running build..."
export USE_BUILD_TIME_DEXOPT=true
export PRODUCT_SYSTEM_PREBUILT_MODULE="${TARGET_NAME}_system_prebuilt"
export PRODUCT_SYSTEM_EXT_PREBUILT_MODULE="${TARGET_NAME}_system_ext_prebuilt"
export PRODUCT_DEX2OAT_PREBUILT_MODULE="${TARGET_NAME}_dex2oat_prebuilt"

build/soong/soong_ui.bash --make-mode TARGET_PRODUCT="${TARGET_NAME}" TARGET_RELEASE=trunk_staging TARGET_BUILD_VARIANT=userdebug droid dist


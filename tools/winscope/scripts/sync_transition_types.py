#!/usr/bin/env python3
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

"""
Script to sync transition types from intDefMapping.json to Winscope's transition_type.ts.
"""

import os
import sys
import re
import datetime


def main():
    # Find the Android build top directory
    android_build_top = os.environ.get("ANDROID_BUILD_TOP")
    if not android_build_top:
        # Try to infer it from current file location (development/tools/winscope/scripts)
        script_dir = os.path.dirname(os.path.abspath(__file__))
        android_build_top = os.path.abspath(os.path.join(script_dir, "../../../.."))

    wm_path = os.path.join(
        android_build_top, "frameworks/base/core/java/android/view/WindowManager.java"
    )
    shell_path = os.path.join(
        android_build_top,
        "frameworks/base/libs/WindowManager/Shell/src/com/android/wm/shell/transition/Transitions.java",
    )
    desktop_path = os.path.join(
        android_build_top,
        "frameworks/base/libs/WindowManager/Shell/src/com/android/wm/shell/desktopmode/DesktopModeTransitionTypes.kt",
    )
    ts_path = os.path.join(
        android_build_top,
        "development/tools/winscope/src/parsers/transitions/transition_type.ts",
    )

    transition_types = {}

    # Constants
    TRANSIT_FIRST_CUSTOM = 1000
    TRANSIT_DESKTOP_MODE_TYPES = 1100

    # 1. Parse WindowManager.java
    if os.path.exists(wm_path):
        print(f"Parsing {wm_path}...")
        with open(wm_path, "r") as f:
            content = f.read()
            # Match "int TRANSIT_NAME = VALUE;"
            matches = re.findall(r"int\s+(TRANSIT_\w+)\s*=\s*(\d+);", content)
            for name, val_str in matches:
                transition_types[name] = int(val_str)
    else:
        print(f"Warning: {wm_path} not found.", file=sys.stderr)

    # 2. Parse Transitions.java
    if os.path.exists(shell_path):
        print(f"Parsing {shell_path}...")
        with open(shell_path, "r") as f:
            content = f.read()
            # Match "public static final int TRANSIT_NAME = TRANSIT_FIRST_CUSTOM + VALUE;"
            matches = re.findall(
                r"public\s+static\s+final\s+int\s+(TRANSIT_\w+)\s*=\s*(?:WindowManager\.)?TRANSIT_FIRST_CUSTOM\s*\+\s*(\d+);",
                content,
            )
            for name, val_str in matches:
                transition_types[name] = TRANSIT_FIRST_CUSTOM + int(val_str)

            # Also match TRANSIT_DESKTOP_MODE_TYPES definition just in case it changes
            # public static final int TRANSIT_DESKTOP_MODE_TYPES = WindowManager.TRANSIT_FIRST_CUSTOM + 100;
            desktop_base_match = re.search(
                r"public\s+static\s+final\s+int\s+TRANSIT_DESKTOP_MODE_TYPES\s*=\s*(?:WindowManager\.)?TRANSIT_FIRST_CUSTOM\s*\+\s*(\d+);",
                content,
            )
            if desktop_base_match:
                TRANSIT_DESKTOP_MODE_TYPES = TRANSIT_FIRST_CUSTOM + int(
                    desktop_base_match.group(1)
                )
    else:
        print(f"Warning: {shell_path} not found.", file=sys.stderr)

    # 3. Parse DesktopModeTransitionTypes.kt
    if os.path.exists(desktop_path):
        print(f"Parsing {desktop_path}...")
        with open(desktop_path, "r") as f:
            content = f.read()
            # Match "const val TRANSIT_NAME = TRANSIT_DESKTOP_MODE_TYPES + VALUE"
            matches = re.findall(
                r"const\s+val\s+(TRANSIT_\w+)\s*=\s*TRANSIT_DESKTOP_MODE_TYPES\s*\+\s*(\d+)",
                content,
            )
            for name, val_str in matches:
                transition_types[name] = TRANSIT_DESKTOP_MODE_TYPES + int(val_str)
    else:
        print(f"Warning: {desktop_path} not found.", file=sys.stderr)

    if not transition_types:
        print("Error: No transition types found! Check regexes.", file=sys.stderr)
        sys.exit(1)

    # Generate TS content
    current_year = datetime.date.today().year
    lines = [
        "/*",
        f" * Copyright (C) {current_year} The Android Open Source Project",
        " *",
        ' * Licensed under the Apache License, Version 2.0 (the "License");',
        " * you may not use this file except in compliance with the License.",
        " * You may obtain a copy of the License at",
        " *",
        " *      http://www.apache.org/licenses/LICENSE-2.0",
        " *",
        " * Unless required by applicable law or agreed to in writing, software",
        ' * distributed under the License is distributed on an "AS IS" BASIS,',
        " * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.",
        " * See the License for the specific language governing permissions and",
        " * limitations under the License.",
        " */",
        "",
        "/**",
        " * The type of a transition.",
        " */",
        "export enum TransitionType {",
        "  UNDEFINED = -1,",
    ]

    # Sort by value
    sorted_items = sorted(transition_types.items(), key=lambda item: item[1])

    for name, val in sorted_items:
        if val == -1:
            continue  # Skip if it's -1, we already added UNDEFINED

        clean_name = name
        if clean_name.startswith("TRANSIT_"):
            clean_name = clean_name[len("TRANSIT_") :]

        if clean_name.startswith("OLD_"):
            continue  # Skip old values to avoid duplicates in enum

        lines.append(f"  {clean_name} = {val},")

    lines.append("}")
    lines.append("")

    print(f"Writing to {ts_path}...")
    with open(ts_path, "w") as f:
        f.write("\n".join(lines))

    print("Successfully synced transition types!")


if __name__ == "__main__":
    main()

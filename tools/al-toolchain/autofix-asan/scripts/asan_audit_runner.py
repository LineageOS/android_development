#!/usr/bin/env python3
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

"""Automated C++ AddressSanitizer (ASan) Audit Runner & Auto-Fix Pipeline.

Discovers native C++ test targets under vendor/google/desktop/, executes them under
SANITIZE_TARGET=address, intercepts logcat crash reports, symbolizes stack traces,
queries Gemini for C++ code patches, reviews them, and verifies compilation and
runtime safety.

Execution Stages:
  1. Target Discovery: Runs Go AST Blueprint parser (bp_parser) to discover C/C++
     test modules (cc_test, cc_test_library).
  2. ASan Execution & Capture: Runs tests via "atest -c" under SANITIZE_TARGET=address
     and captures logcat and TradeFed host log reports.
  3. Symbolization & Parsing: Symbolizes crash stack traces with development/scripts/stack
     and parses faulting C++ source files, line numbers, and ASan error types.
  4. AI Auto-Fix & Review (Stage 1 & 2): Queries Gemini Auto-Fixer for surgical patches,
     verifies them with Gemini Reviewer before applying to disk.
  5. Soong Build & Verification (Stage 3 & 4): Compiles patches with Soong (m <target>)
     and re-verifies runtime safety with "atest".

Incremental Verification and Fallback:
  If an applied patch fails compilation or fails Reviewer Agent inspection, the
  script reverts the workspace to git HEAD (git checkout HEAD -- <file>), records
  rejection details to out/asan_rejections.jsonl, and flags the target for
  developer review.
"""

import argparse
import dataclasses
import json
import logging
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from typing import Any, Literal, Sequence

_DEFAULT_MAX_ITERATIONS = 20

# Valid C/C++ source and header file extensions.
# Filtering by extension and checking file existence eliminates compiled binary
# files (.so, .o, .a), prebuilts, and out/ build artifacts.
_CPP_EXTENSIONS = (
    "cpp",
    "cc",
    "cxx",
    "c++",
    "c",
    "h",
    "hpp",
    "hh",
    "hxx",
    "inc",
    "inl",
    "i",
    "ii",
)
_EXT_PATTERN = "|".join(re.escape(ext) for ext in _CPP_EXTENSIONS)

# Regular expression to extract stack frame details (Group 1: file path, Group 2: line number).
# Frame index (#0), address (0x.../pc), and column number (:col) are optional (?) so the
# pattern seamlessly matches both raw logcat traces (#0 0x... in ...) and symbolized output
# tables (00000000000b85b0 function() file:line).
_ASAN_FRAME_RE = re.compile(
    rf"""
    (?:\#\d+\s+)?         # Frame index e.g. '#0 ' (optional for symbolized output)
    (?:                   # Address or PC offset (optional)
      0x[0-9a-fA-F]+\s+in #   - Absolute address e.g. '0x7f9a123 in'
      |                   #   or
      pc\s+[0-9a-fA-F]+\s*#   - Program counter e.g. 'pc 00000000001aee94'
    )?
    .*?                   # Function signature or module details (non-greedy)
    ([a-zA-Z0-9_\-/]+[.]  # Group 1: Source file path
      (?:{_EXT_PATTERN}))
    :(\d+)                # Group 2: Line number
    (?::\d+)?             # Column number e.g. ':12' (optional)
    """,
    re.VERBOSE | re.ASCII,
)

# Regular expression matching error headers in logs: ASan crash summaries
# capturing bug type into Group 1.
_ERROR_PATTERN = re.compile(
    r"""
    (?:SUMMARY|ERROR):\s+AddressSanitizer:\s+([a-zA-Z0-9_-]+) # Group 1: ASan crash type
    """,
    re.VERBOSE | re.ASCII,
)


@dataclasses.dataclass
class ASanCrashReport:
    """Represents an isolated ASan crash report extracted from logcat."""

    file_path: str
    fault_line: int
    bug_type: str
    symbolized_stack: str


@dataclasses.dataclass
class AuditContext:
    """Encapsulates common environment and execution configuration.

    Attributes:
        android_root: Absolute path to the Android source repository root.
        target_product: Target build product (e.g. cf_x86_64_desktop).
        prompts_dir: Path to prompt template files.
        skill_content: Optional guidelines loaded from SKILL.md.
    """

    android_root: Path
    target_product: str
    prompts_dir: Path
    skill_content: str = ""


def _find_android_root(start_path: Path | None = None) -> Path | None:
    """Searches directory hierarchy for the Android root containing `.repo`."""
    curr = (start_path or Path.cwd()).resolve()
    while True:
        if (curr / ".repo").is_dir():
            return curr
        if curr == Path("/") or curr.parent == curr:
            return None
        curr = curr.parent


def _discover_targets(
    android_root: Path, target_dir: Path
) -> list[tuple[str, str]]:
    """Runs the Go Blueprint parser to discover C/C++ test directives."""
    bp_parser_dir = (
        android_root / "development/tools/al-toolchain/autofix-asan/bp_parser"
    )
    if not bp_parser_dir.is_dir():
        return []

    if not shutil.which("go"):
        raise RuntimeError(
            'Go compiler "go" not found on PATH; cannot run Blueprint parser.'
        )

    abs_target_dir = (
        target_dir
        if target_dir.is_absolute()
        else (android_root / target_dir).resolve()
    )
    cmd = (
        "go",
        "run",
        ".",
        "--native-only",
        "--json",
        "--dir",
        str(abs_target_dir),
    )
    res = subprocess.run(
        cmd,
        cwd=str(bp_parser_dir),
        capture_output=True,
        text=True,
        check=True,
    )

    data = json.loads(res.stdout)
    return [
        (
            m.get("name", ""),
            (
                str(Path(p).relative_to(android_root))
                if (p := m.get("path", ""))
                and Path(p).is_relative_to(android_root)
                else p
            ),
        )
        for m in data
    ]


def _run_soong_build(
    android_root: Path,
    target_product: str,
    target_name: str,
    timeout_seconds: int = 600,
) -> tuple[bool, str, str]:
    """Runs Soong build to compile target under AddressSanitizer (ASan)."""
    pass


def _extract_failure_error_snippet(test_output: str) -> str:
    """Extracts key error log lines from test execution output."""
    pass


def _run_atest_and_capture_logcat(
    android_root: Path, target_product: str, target_name: str
) -> tuple[int, bool, str, str]:
    """Executes test target via `atest -c` under ASan and captures logcat."""
    pass


def _symbolize_stack_trace(
    android_root: Path, target_product: str, raw_logcat: str
) -> str:
    """Symbolizes raw logcat output using the development/scripts/stack utility."""
    pass


def _parse_asan_crash_report(
    android_root: Path, symbolized_stack: str
) -> ASanCrashReport | None:
    """Extracts faulting user C++ source file, line, and bug type from stack trace."""
    pass


def _query_gemini(
    crash: ASanCrashReport,
    file_content: str,
    track: Literal["autofix", "review"],
    ctx: AuditContext,
    target_code: str | None = None,
    replacement_code: str | None = None,
) -> dict[str, Any] | None:
    """Formats prompt template, queries Gemini via Jetski CLI, and parses JSON response."""
    pass


def _apply_fix(
    android_root: Path,
    file_path: Path,
    fault_line: int,
    target_code: str,
    replacement_code: str,
) -> bool:
    """Replaces target_code with replacement_code in source file."""
    pass


def _revert_file(android_root: Path, file_path: Path) -> None:
    """Reverts modified file to git HEAD state."""
    pass


def _record_rejection(
    android_root: Path,
    target_name: str,
    file_path: str,
    fault_line: int,
    reason: str,
) -> None:
    """Records patch rejection details into `out/asan_rejections.jsonl`."""
    pass


def _is_oscillating_patch(
    file_path: str,
    target_code: str,
    replacement_code: str,
    seen_patches: set[tuple[str, str, str]],
) -> bool:
    """Detects if a proposed edit repeats or reverses a previously applied patch."""
    pass


def _read_file_window(
    abs_file: Path, fault_line: int, window_radius: int = 150
) -> str:
    """Reads file content, returning a line-bounded window if content is large."""
    pass


def _run_single_target_audit(
    android_root: Path,
    target_product: str,
    target_name: str,
    max_iterations: int,
    dry_run: bool,
    prompts_dir: Path,
    skill_content: str,
) -> tuple[str, str]:
    """Audits and autofixes a single C++ test target iteratively."""
    logging.info(
        "[STUB] Auditing single target %s in dry-run mode...", target_name
    )
    return "PASSED", "Clean stub execution"


def _run_audit_loop(
    android_root: Path,
    target_dir: Path,
    target_product: str,
    max_iterations: int,
    dry_run: bool,
    scripts_dir: Path,
    file_filter: str | None = None,
) -> bool:
    """Discovers test targets and executes ASan audit loop."""
    targets = _discover_targets(android_root, target_dir)
    if file_filter:
        targets = [tup for tup in targets if file_filter in tup[0]]
    logging.info(
        "Discovered %d test targets to audit under %s:",
        len(targets),
        target_dir,
    )
    for idx, (t, bp_path) in enumerate(targets, 1):
        bp_info = f" ({bp_path})" if bp_path else ""
        logging.info("  [%d/%d] %s%s", idx, len(targets), t, bp_info)
    return True


def _parse_args(argv: Sequence[str]) -> argparse.Namespace:
    """Parses command-line arguments for ASan audit runner."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--android-root",
        type=Path,
        help="Absolute path to root of Android source repository.",
    )
    parser.add_argument(
        "--dir",
        type=Path,
        required=True,
        help="Target directory to discover Android.bp test modules.",
    )
    parser.add_argument(
        "--target-product",
        default="cf_x86_64_desktop",
        help="Android target product to compile.",
    )
    parser.add_argument(
        "--max-iterations",
        type=int,
        default=_DEFAULT_MAX_ITERATIONS,
        help="Maximum number of AI fix cycles to run.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run diagnostics without applying fixes.",
    )
    parser.add_argument(
        "--file-filter",
        help="Filter target test modules matching this substring.",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Enable verbose debug logging output.",
    )
    return parser.parse_args(argv)


def main(argv: Sequence[str]) -> int:
    """Main entry point for ASan audit runner script.

    Args:
        argv: Command-line arguments sequence (excluding script name sys.argv[0]).

    Returns:
        Exit code integer (0 for success, non-zero for error).
    """
    args = _parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s - %(levelname)s - %(message)s",
    )

    android_root = args.android_root
    if android_root:
        android_root = android_root.resolve()
    elif android_root := _find_android_root():
        logging.info("Auto-detected Android root: %s", android_root)
        android_root = android_root.resolve()
    else:
        logging.error("Could not auto-detect Android root.")
        return 1

    scripts_dir = Path(__file__).parent.resolve()

    success = _run_audit_loop(
        android_root,
        args.dir,
        args.target_product,
        args.max_iterations,
        args.dry_run,
        scripts_dir,
        args.file_filter,
    )
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

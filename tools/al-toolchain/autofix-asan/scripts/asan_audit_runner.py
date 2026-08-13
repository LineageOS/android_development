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
     test modules.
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
import shlex
import shutil
import subprocess
import sys
from typing import Any, Literal, Sequence

_DEFAULT_MAX_ITERATIONS = 20

# Maximum number of stack trace lines to send to Gemini. Top ~80 lines contain all
# the ASan faulting frames while trimming irrelevant post-crash logcat/TradeFed tail noise.
_MAX_STACK_LINES_FOR_GEMINI = 80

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
    """Represents an isolated ASan crash report extracted from logcat.

    Attributes:
        file_path: Relative path to the faulting C++ source file.
        fault_line: Line number where the memory corruption occurred.
        bug_type: Category of ASan error (e.g. heap-use-after-free).
        symbolized_stack: Full symbolized stack trace extracted from stack tool.
    """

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
        skill_path: Path to the required SKILL.md guidelines file.
        skill_content: System guidelines content loaded from SKILL.md.
        target_dir: Target directory containing test modules.
        max_iterations: Maximum number of AI fix cycles to run per target.
        dry_run: Whether to run diagnostics without applying fixes.
        file_filter: Optional substring filter for test target module names.
        build_variant: Android build variant (e.g. userdebug).
        gemini_cli_path: Optional custom path to Gemini AI CLI executable.
    """

    android_root: Path
    target_product: str
    prompts_dir: Path
    skill_path: Path
    skill_content: str
    target_dir: Path | None = None
    max_iterations: int = _DEFAULT_MAX_ITERATIONS
    dry_run: bool = False
    file_filter: str | None = None
    build_variant: str = "userdebug"
    gemini_cli_path: Path | None = None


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
    bp_parser_dir = (Path(__file__).parent.parent / "bp_parser").resolve()
    if not bp_parser_dir.is_dir():
        bp_parser_dir = (
            android_root
            / "development/tools/al-toolchain/autofix-asan/bp_parser"
        ).resolve()
    if not bp_parser_dir.is_dir():
        raise RuntimeError(f"bp_parser directory not found at {bp_parser_dir}")

    if not shutil.which("go"):
        raise RuntimeError(
            'Go compiler "go" not found on PATH; cannot run Blueprint parser.'
        )

    logging.debug("Loading bp_parser module from %s", bp_parser_dir)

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
    build_variant: str = "userdebug",
    timeout_seconds: int = 600,
) -> tuple[bool, str, str]:
    """Runs Soong build to compile target under AddressSanitizer (ASan)."""
    logging.info("Running incremental ASan build for %s...", target_name)
    # NOTE: Can be parameterized to support other sanitizers like ubsan.
    cmd = (
        "build/soong/soong_ui.bash",
        "--make-mode",
        f"TARGET_PRODUCT={target_product}",
        "TARGET_RELEASE=arsp_trunk_staging",
        f"TARGET_BUILD_VARIANT={build_variant}",
        "SANITIZE_TARGET=address",
        target_name,
    )
    res = subprocess.run(
        cmd,
        cwd=str(android_root),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        encoding="utf-8",
        errors="replace",
        timeout=timeout_seconds,
        check=False,
    )

    error_log_path = android_root / "out/asan_build_error.log"
    error_log_path.parent.mkdir(parents=True, exist_ok=True)
    error_log_path.write_text(res.stdout + res.stderr, encoding="utf-8")

    return res.returncode == 0, res.stdout, res.stderr


def _extract_failure_error_snippet(test_output: str) -> str:
    """Extracts key error log lines from test execution output."""
    matches: list[str] = []
    non_empty: list[str] = []

    for line in test_output.splitlines():
        if stripped := line.strip():
            non_empty.append(stripped)
            if _ERROR_PATTERN.search(stripped):
                matches.append(stripped)

    if matches:
        unique_matches = list(dict.fromkeys(matches))
        return " | ".join(unique_matches[:4])

    return (
        " | ".join(non_empty[-3:])
        if non_empty
        else "No error snippet available."
    )


def _run_atest_and_capture_logcat(
    android_root: Path, target_product: str, target_name: str
) -> tuple[int, bool, str, str]:
    """Executes test target via `atest -c` under ASan and captures logcat."""
    adb_bin = shutil.which("adb") or "adb"
    subprocess.run([adb_bin, "logcat", "-c"], check=False)

    atest_path = android_root / "prebuilts/asuite/atest/atest"
    atest_bin = (
        shutil.which("atest")
        or (str(atest_path) if atest_path.is_file() else None)
        or "atest"
    )
    logging.info(
        "Running test %s via atest under ASan (SANITIZE_TARGET=address)...",
        target_name,
    )
    env = os.environ.copy()
    env["SANITIZE_TARGET"] = "address"
    atest_res = subprocess.run(
        [atest_bin, "-c", target_name],
        cwd=str(android_root),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        check=False,
    )

    logcat_res = subprocess.run(
        [adb_bin, "logcat", "-d"],
        cwd=str(android_root),
        capture_output=True,
        text=True,
        check=False,
    )

    combined_log = f"{logcat_res.stdout}\n{atest_res.stdout}"
    has_asan_crash = bool(_ERROR_PATTERN.search(combined_log))

    return atest_res.returncode, has_asan_crash, combined_log, atest_res.stdout


def _symbolize_stack_trace(
    android_root: Path,
    target_product: str,
    raw_logcat: str,
    target_name: str = "",
) -> str:
    """Symbolizes raw logcat output using the development/scripts/stack utility."""
    stack_script = android_root / "development/scripts/stack"
    if not stack_script.is_file():
        raise RuntimeError(
            f"Stack symbolizer script not found at {stack_script}"
        )

    symbols_dir = android_root / f"out/target/product/{target_product}/symbols"
    if not symbols_dir.is_dir():
        symbols_dirs = list(android_root.glob("out/target/product/*/symbols"))
        if not symbols_dirs:
            raise RuntimeError(
                f"Symbols directory not found under {android_root / 'out/target/product'}"
            )
        # Prefer the symbols directory that contains the target binary symbols
        matching_dirs = [
            d
            for d in symbols_dirs
            if target_name and list(d.rglob(f"*{target_name}*"))
        ]
        chosen_dir = matching_dirs[0] if matching_dirs else symbols_dirs[0]
        logging.warning(
            "Symbols directory for target product '%s' not found. "
            "Falling back to symbols at '%s'.",
            target_product,
            chosen_dir,
        )
        symbols_dir = chosen_dir

    # Note: Android's `development/scripts/stack` script maps target device
    # execution paths like `/data/local/tmp/<test_binary>` to `$SYMBOLS_DIR/data/local/tmp/<test_binary>`.
    symbols_tmp_dir = symbols_dir / "data/local/tmp"
    symbols_tmp_dir.mkdir(parents=True, exist_ok=True)
    copied_symbols: list[Path] = []
    try:
        for extra_dir_name in (
            "testcases",
            "data/nativetest",
            "data/nativetest64",
        ):
            extra_dir = symbols_dir / extra_dir_name
            if extra_dir.exists():
                for sym in extra_dir.rglob("*"):
                    if sym.is_file() and sym.suffix != ".config":
                        dest = symbols_tmp_dir / sym.name
                        if not dest.exists():
                            try:
                                shutil.copy2(sym, dest)
                                copied_symbols.append(dest)
                            except OSError as e:
                                logging.debug(
                                    "Failed to copy symbol file %s: %s", sym, e
                                )

        try:
            res = subprocess.run(
                (str(stack_script), "--symbols-dir", str(symbols_dir)),
                input=raw_logcat,
                capture_output=True,
                text=True,
                check=True,
            )
            stripped_stdout = res.stdout.strip()
            if not stripped_stdout:
                raise RuntimeError("Stack symbolizer returned empty output")
            return stripped_stdout
        except (subprocess.CalledProcessError, OSError) as e:
            raise RuntimeError(
                f"Stack symbolization process failed: {e}"
            ) from e
    finally:
        for sym_file in copied_symbols:
            sym_file.unlink(missing_ok=True)


def _parse_asan_crash_report(
    android_root: Path, symbolized_stack: str
) -> ASanCrashReport | None:
    """Extracts faulting user C++ source file, line, and bug type from stack trace."""
    bug_type = "unknown-memory-error"
    if m := _ERROR_PATTERN.search(symbolized_stack):
        bug_type = m.group(1)

    for m in _ASAN_FRAME_RE.finditer(symbolized_stack):
        f_path, l_str = m.group(1), m.group(2)
        if (android_root / f_path).is_file():
            return ASanCrashReport(
                file_path=f_path,
                fault_line=int(l_str),
                bug_type=bug_type,
                symbolized_stack=symbolized_stack,
            )

    return None


def _query_gemini(
    crash: ASanCrashReport,
    file_content: str,
    track: Literal["autofix", "review"],
    ctx: AuditContext,
    target_code: str = "",
    replacement_code: str = "",
) -> dict[str, Any] | None:
    """Formats prompt template, queries Gemini via AI CLI, and parses JSON response."""
    filename = "review_prompt.md" if track == "review" else "autofix_prompt.md"
    prompt_file = ctx.prompts_dir / filename
    if not prompt_file.exists():
        logging.warning("Prompt template missing: %s", prompt_file)
        return None

    try:
        template = prompt_file.read_text(encoding="utf-8")
        clean_stack = "\n".join(
            crash.symbolized_stack.splitlines()[:_MAX_STACK_LINES_FOR_GEMINI]
        )
        prompt = template.format(
            file_path=crash.file_path,
            fault_line=crash.fault_line,
            asan_bug_type=crash.bug_type,
            symbolized_stack=clean_stack,
            file_content=file_content,
            target_code=target_code,
            replacement_code=replacement_code,
        )
        prompt += (
            "\n\nAdditional System Guidelines (loaded from SKILL.md):\n"
            f"{ctx.skill_content}"
        )
        ref_file = (
            ctx.skill_path.parent / "references" / f"{crash.bug_type}.md"
        )
        if ref_file.is_file():
            prompt += (
                f"\n\n---\n# Targeted Reference Guide ({crash.bug_type}):\n"
                + ref_file.read_text(encoding="utf-8")
            )
    except (OSError, ValueError, KeyError) as e:
        logging.error(
            "Failed to load or format prompt template %s: %s", prompt_file, e
        )
        return None

    strict_prompt = (
        "You are a C++ memory safety expert. You must only read the provided"
        " input and respond immediately in valid JSON format. You are strictly"
        " restricted from calling tools or executing commands. This is a"
        " one-turn response.\n\nInput:\n"
        f"{prompt}"
    )
    # Resolves Gemini AI CLI binary location prioritizing:
    # 1. AuditContext CLI argument (--gemini-cli-path)
    # 2. GEMINI_CLI_PATH environment variable
    cli_bin = (
        str(ctx.gemini_cli_path) if ctx.gemini_cli_path else None
    ) or os.environ.get("GEMINI_CLI_PATH")
    if not cli_bin:
        logging.error(
            "Gemini AI CLI executable path not configured. Set GEMINI_CLI_PATH"
            " environment variable or pass --gemini-cli-path flag."
        )
        return None

    cmd = (
        cli_bin,
        "--print",
        strict_prompt,
    )

    try:
        res = subprocess.run(
            cmd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=True,
            timeout=300,
        )
        response_text = res.stdout.strip()
        max_bytes = 256 * 1024  # 256KB max JSON response threshold
        if len(response_text) > max_bytes:
            logging.error(
                "Gemini response exceeded max size limit (%d > %d)",
                len(response_text),
                max_bytes,
            )
            return None

        start_idx = response_text.find("{")
        end_idx = response_text.rfind("}")
        if start_idx != -1 and end_idx != -1 and start_idx < end_idx:
            return json.loads(response_text[start_idx : end_idx + 1])

        logging.error(
            "Failed to locate JSON object in response: %s", response_text
        )
        return None
    except FileNotFoundError:
        logging.error(
            "Gemini AI CLI executable not found at %s. Please check path.",
            cli_bin,
        )
        return None
    except (json.JSONDecodeError, ValueError, subprocess.SubprocessError):
        logging.exception("Failed to query or parse Gemini JSON response")
        return None


def _apply_fix(
    android_root: Path,
    file_path: Path,
    fault_line: int,
    target_code: str,
    replacement_code: str,
) -> bool:
    """Replaces target_code with replacement_code in source file."""
    if not target_code.strip():
        logging.warning("Empty target_code provided for %s", file_path)
        return False

    abs_path = (android_root / file_path).resolve()
    if not abs_path.is_file():
        logging.error("Target file does not exist: %s", abs_path)
        return False

    content = abs_path.read_text(encoding="utf-8")

    # Strategy 1: Unique global match
    if content.count(target_code) == 1:
        abs_path.write_text(
            content.replace(target_code, replacement_code, 1), encoding="utf-8"
        )
        logging.info("Applied patch to %s", file_path)
        return True

    # Strategy 2: Window-based match around fault_line
    lines = content.splitlines(keepends=True)
    window_start = max(0, fault_line - 51)
    window_end = min(len(lines), fault_line + 49)
    window_text = "".join(lines[window_start:window_end])

    if (idx := window_text.find(target_code)) != -1:
        prefix_len = len("".join(lines[:window_start])) + idx
        new_content = (
            content[:prefix_len]
            + replacement_code
            + content[prefix_len + len(target_code) :]
        )
        abs_path.write_text(new_content, encoding="utf-8")
        logging.info("Applied window-based patch to %s", file_path)
        return True

    # Strategy 3: Line-normalized match around fault_line (ignoring trailing whitespace)
    target_lines_clean = [line.rstrip() for line in target_code.splitlines()]
    if target_lines_clean:
        for i in range(
            window_start, max(0, window_end - len(target_lines_clean) + 1)
        ):
            if [
                l.rstrip() for l in lines[i : i + len(target_lines_clean)]
            ] == target_lines_clean:
                new_content = (
                    "".join(lines[:i])
                    + replacement_code
                    + "\n"
                    + "".join(lines[i + len(target_lines_clean) :])
                )
                abs_path.write_text(new_content, encoding="utf-8")
                logging.info("Applied line-normalized patch to %s", file_path)
                return True

    logging.warning("Could not locate target_code block in %s", file_path)
    return False


def _revert_file(android_root: Path, file_path: Path) -> None:
    """Reverts modified file to git HEAD state."""
    abs_path = android_root / file_path
    file_dir = abs_path.parent
    cmd = ("git", "checkout", "HEAD", "--", abs_path.name)
    logging.info("Reverting changes via command: %s", shlex.join(cmd))
    subprocess.run(
        cmd,
        cwd=str(file_dir),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )


def _record_rejection(
    android_root: Path,
    target_name: str,
    file_path: str,
    fault_line: int,
    reason: str,
) -> None:
    """Records patch rejection details into `out/asan_rejections.jsonl`."""
    report_path = android_root / "out/asan_rejections.jsonl"
    entry = {
        "target": target_name,
        "file": file_path,
        "line": fault_line,
        "reason": reason,
    }
    report_path.parent.mkdir(parents=True, exist_ok=True)
    with report_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")
    logging.info("Recorded rejection in %s", report_path)


def _is_oscillating_patch(
    file_path: str,
    target_code: str,
    replacement_code: str,
    seen_patches: set[tuple[str, str, str]],
) -> bool:
    """Detects if a proposed edit repeats or reverses a previously applied patch."""
    forward_patch = (file_path, target_code.strip(), replacement_code.strip())
    reverse_patch = (file_path, replacement_code.strip(), target_code.strip())
    if forward_patch in seen_patches or reverse_patch in seen_patches:
        return True
    seen_patches.add(forward_patch)
    return False


def _read_file_window(
    abs_file: Path, fault_line: int, window_radius: int = 150
) -> str:
    """Reads file content, returning a line-bounded window if content is large."""
    file_content = abs_file.read_text(encoding="utf-8", errors="replace")
    lines = file_content.splitlines()
    if len(lines) > window_radius * 2:
        start_l = max(0, fault_line - window_radius)
        end_l = min(len(lines), fault_line + window_radius)
        return "\n".join(lines[start_l:end_l])
    return file_content


def _generate_and_review_patch(
    ctx: AuditContext,
    target_name: str,
    crash: ASanCrashReport,
    file_content: str,
    seen_patches: set[tuple[str, str, str]],
) -> tuple[str, str] | None:
    """Queries Auto-Fixer and Reviewer agents to propose and approve a patch."""
    # Stage 1: Auto-Fixer Query
    fix_data = _query_gemini(
        crash,
        file_content,
        "autofix",
        ctx,
    )
    if (
        not fix_data
        or "target_code" not in fix_data
        or "replacement_code" not in fix_data
    ):
        reason = "Auto-Fixer returned invalid JSON."
        logging.warning("Patch rejected: %s", reason)
        _record_rejection(
            ctx.android_root,
            target_name,
            crash.file_path,
            crash.fault_line,
            reason,
        )
        return None

    target_code, replacement_code = (
        fix_data["target_code"],
        fix_data["replacement_code"],
    )
    logging.info("Gemini Target Code Block:\n%s", target_code)
    logging.info("Gemini Proposed Replacement:\n%s", replacement_code)

    # Ping-Pong / Oscillating Loop Detection
    if _is_oscillating_patch(
        crash.file_path, target_code, replacement_code, seen_patches
    ):
        reason = f"Detected oscillating patch loop for {crash.file_path}."
        logging.warning("Patch rejected: %s", reason)
        _record_rejection(
            ctx.android_root,
            target_name,
            crash.file_path,
            crash.fault_line,
            reason,
        )
        return None

    # Stage 2: Reviewer Verification
    review = _query_gemini(
        crash,
        file_content,
        "review",
        ctx,
        target_code,
        replacement_code,
    )
    if not review or review.get("decision", "").lower() != "approve":
        reason = (
            f"Reviewer rejected: {review.get('reason', 'No explanation provided')}"
            if review
            else "No Reviewer response."
        )
        logging.warning("Patch rejected: %s", reason)
        _record_rejection(
            ctx.android_root,
            target_name,
            crash.file_path,
            crash.fault_line,
            reason,
        )
        return None

    logging.info(
        "Reviewer Agent approved proposed patch for %s", crash.file_path
    )
    return target_code, replacement_code


def _apply_and_verify_patch(
    ctx: AuditContext,
    target_name: str,
    crash: ASanCrashReport,
    target_code: str,
    replacement_code: str,
) -> bool:
    """Applies patch to disk and verifies Soong build compilation."""
    # Stage 3: Apply Patch to Disk
    if not _apply_fix(
        ctx.android_root,
        Path(crash.file_path),
        crash.fault_line,
        target_code,
        replacement_code,
    ):
        _record_rejection(
            ctx.android_root,
            target_name,
            crash.file_path,
            crash.fault_line,
            "Target code block not found.",
        )
        return False

    # Stage 4: Soong Build Verification
    build_ok, build_out, build_err = _run_soong_build(
        ctx.android_root,
        ctx.target_product,
        target_name,
        build_variant=ctx.build_variant,
    )
    if not build_ok:
        err_snippet = "\n".join(
            (build_err or build_out).strip().splitlines()[-10:]
        )
        logging.warning(
            "Build failed after patch to %s:\n%s\nReverting...",
            crash.file_path,
            err_snippet,
        )
        _revert_file(ctx.android_root, Path(crash.file_path))
        _record_rejection(
            ctx.android_root,
            target_name,
            crash.file_path,
            crash.fault_line,
            "Patch introduced compilation failure.",
        )
        return False

    logging.info("Soong build succeeded cleanly for %s!", target_name)
    return True


def _run_single_repair_cycle(
    target_name: str,
    ctx: AuditContext,
    seen_patches: set[tuple[str, str, str]],
) -> tuple[bool, str, bool]:
    """Executes a single cycle of test, symbolization, AI repair, and verification."""
    returncode, has_asan_crash, raw_logcat, atest_out = (
        _run_atest_and_capture_logcat(
            ctx.android_root, ctx.target_product, target_name
        )
    )

    if not has_asan_crash:
        if returncode == 0:
            return False, "Target ran clean with 0 ASan crashes!", True
        err_summary = _extract_failure_error_snippet(atest_out)
        logging.warning(
            "Target %s failed with non-ASan runtime error (exit code %d): %s",
            target_name,
            returncode,
            err_summary,
        )
        return (
            False,
            f"Non-ASan runtime error (exit code {returncode}): {err_summary}",
            False,
        )

    symbolized_stack = _symbolize_stack_trace(
        ctx.android_root, ctx.target_product, raw_logcat, target_name
    )
    crash = _parse_asan_crash_report(
        ctx.android_root, f"{raw_logcat}\n{symbolized_stack}"
    )

    if not crash:
        logging.info(
            "ASan debug symbols missing for %s. Building with Soong and retrying...",
            target_name,
        )
        build_ok, _, _ = _run_soong_build(
            ctx.android_root,
            ctx.target_product,
            target_name,
            build_variant=ctx.build_variant,
        )
        if build_ok:
            returncode, has_asan_crash, raw_logcat, atest_out = (
                _run_atest_and_capture_logcat(
                    ctx.android_root, ctx.target_product, target_name
                )
            )
            symbolized_stack = _symbolize_stack_trace(
                ctx.android_root, ctx.target_product, raw_logcat, target_name
            )
            crash = _parse_asan_crash_report(
                ctx.android_root, f"{raw_logcat}\n{symbolized_stack}"
            )

    if not crash:
        logging.error(
            "Could not parse faulting C++ source line for %s", target_name
        )
        return False, "Unparseable ASan stack trace", False

    logging.info(
        "Parsed ASan crash: %s at %s:%d",
        crash.bug_type,
        crash.file_path,
        crash.fault_line,
    )

    abs_file = ctx.android_root / crash.file_path
    if not abs_file.is_file():
        logging.error("Faulting file does not exist: %s", abs_file)
        return False, f"File missing: {crash.file_path}", False

    file_content = _read_file_window(abs_file, crash.fault_line)

    patch_pair = _generate_and_review_patch(
        ctx, target_name, crash, file_content, seen_patches
    )
    if not patch_pair:
        return False, "Patch generation or review failed", False

    target_code, replacement_code = patch_pair
    if not _apply_and_verify_patch(
        ctx, target_name, crash, target_code, replacement_code
    ):
        return False, "Patch application or build verification failed", False

    logging.info("Re-running atest under ASan to verify runtime safety...")
    return True, "Applied patch successfully", True


def _run_single_target_audit(
    target_name: str,
    ctx: AuditContext,
) -> tuple[str, str]:
    """Audits and autofixes a single C++ test target iteratively."""
    if ctx.dry_run:
        logging.info(
            "[DRY-RUN] Auditing target %s in dry-run mode...", target_name
        )
        return "PASSED", "Clean dry-run"

    fixed_any = False
    seen_patches: set[tuple[str, str, str]] = set()

    for cycle in range(1, ctx.max_iterations + 1):
        logging.info(
            "--- Iteration %d/%d for %s ---",
            cycle,
            ctx.max_iterations,
            target_name,
        )
        should_continue, reason, is_success = _run_single_repair_cycle(
            target_name,
            ctx,
            seen_patches,
        )
        if should_continue:
            fixed_any = True
            continue

        if is_success:
            logging.info(
                "Target %s ran clean with 0 ASan crashes!",
                target_name,
            )
            return (
                ("FIXED", "Successfully auto-repaired by Gemini")
                if fixed_any
                else ("PASSED", "Passed clean")
            )
        return "FAILED", reason

    return "FAILED", "Exceeded max iterations"


def _run_audit_loop(ctx: AuditContext) -> bool:
    """Discovers test targets and executes ASan audit loop."""
    if not ctx.target_dir:
        logging.error("Target directory not specified.")
        return False

    if not ctx.dry_run and not shutil.which("adb"):
        raise RuntimeError(
            'Android Debug Bridge "adb" not found on PATH; required for logcat interception.'
        )

    report_path = ctx.android_root / "out" / "asan_rejections.jsonl"
    if report_path.exists():
        report_path.unlink()

    targets = _discover_targets(ctx.android_root, ctx.target_dir)
    if ctx.file_filter:
        targets = [tup for tup in targets if ctx.file_filter in tup[0]]

    logging.info(
        "Discovered %d test targets to audit under %s:",
        len(targets),
        ctx.target_dir,
    )
    for idx, (t, bp_path) in enumerate(targets, 1):
        bp_info = f" ({bp_path})" if bp_path else ""
        logging.info("  [%d/%d] %s%s", idx, len(targets), t, bp_info)

    passed_targets: list[tuple[str, str]] = []
    fixed_targets: list[tuple[str, str]] = []
    failed_targets: list[tuple[str, str]] = []

    for idx, (target, bp_path) in enumerate(targets, 1):
        bp_info = f" ({bp_path})" if bp_path else ""
        logging.info(
            "=== Auditing Target [%d/%d]: %s%s ===",
            idx,
            len(targets),
            target,
            bp_info,
        )
        status, reason = _run_single_target_audit(
            target,
            ctx,
        )
        if status == "PASSED":
            passed_targets.append((target, reason))
        elif status == "FIXED":
            fixed_targets.append((target, reason))
        else:
            failed_targets.append((target, reason))

    print("\n" + "=" * 80)
    print("                           ASAN AUDIT RUNNER SUMMARY")
    print("=" * 80)
    print(f"Total Targets Audited: {len(targets)}\n")

    print(f"PASSED (Clean ASan): {len(passed_targets)} target(s)")
    for t, r in passed_targets:
        print(f"   - {t}")

    print(f"\nAUTO-FIXED BY GEMINI: {len(fixed_targets)} target(s)")
    for t, r in fixed_targets:
        print(f"   - {t}")

    print(
        f"\nFAILED (Build or Runtime Error): {len(failed_targets)} target(s)"
    )
    for t, r in failed_targets:
        print(f"   - {t}: {r}")
    print("=" * 80 + "\n")

    return len(failed_targets) == 0


def _parse_args(argv: Sequence[str]) -> argparse.Namespace:
    """Parses command-line arguments for ASan audit runner."""
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--android-root",
        type=Path,
        help=(
            "Absolute path to the root of the Android source repository. "
            "If omitted, will attempt to auto-detect by searching upwards "
            "for a .repo directory."
        ),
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
        "--build-variant",
        default="userdebug",
        help="Android build variant (e.g. userdebug, eng).",
    )
    parser.add_argument(
        "--gemini-cli-path",
        type=Path,
        help="Custom path to Gemini AI CLI binary executable.",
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
        logging.error(
            "Could not auto-detect Android root (no .repo directory found in"
            " parents). Please specify it explicitly."
        )
        return 1

    scripts_dir = Path(__file__).parent.resolve()
    prompts_dir = scripts_dir.parent / "prompts"
    skill_path = (
        android_root
        / "vendor/unbundled_google/tools/gemini-utils/skills/llvm/llvm-asan-checker/SKILL.md"
    )
    if not skill_path.is_file():
        logging.error("Required skill file not found at: %s", skill_path)
        return 1

    try:
        skill_content = skill_path.read_text(encoding="utf-8")
    except OSError:
        logging.exception("Failed to read required skill file %s", skill_path)
        return 1

    ctx = AuditContext(
        android_root=android_root,
        target_product=args.target_product,
        prompts_dir=prompts_dir,
        target_dir=args.dir,
        max_iterations=args.max_iterations,
        dry_run=args.dry_run,
        file_filter=args.file_filter,
        build_variant=args.build_variant,
        skill_path=skill_path,
        skill_content=skill_content,
        gemini_cli_path=args.gemini_cli_path,
    )

    success = _run_audit_loop(ctx)
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

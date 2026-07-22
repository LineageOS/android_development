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

"""Automated Clippy lint resolver using Gemini.

This script executes Soong builds to compile Rust targets with Clippy warnings
enabled, parses the raw JSON diagnostics, categorizes them into different Tracks
based on applicability, and programmatically applies fixes.

### Execution Tracks:
1. **Track A:** Invokes the Rust-based autofixer tool located in the parent
   directory (`fix-clippy-lints/`) to resolve safe warnings first.
2. **Track B:** Used when the compiler provides suggested replacements. We call
   Gemini to review the suggestion alongside the source code context to either
   approve or reject it.
3. **Track C:** Used when the compiler does not provide suggestions. We ask
   Gemini to generate a custom code rewrite (patch) based on the clippy error
   and our warning guidelines.

### Incremental Verification and Fallback:
After applying any Track B or Track C change, the script immediately runs
an incremental build (`_run_build`). If compilation fails, the script reverts
the file to git HEAD, records the failure, and moves to the next warning. This
guarantees that the pipeline never leaves the codebase in a broken state.

If Track B is attempted but fails (either rejected by Gemini or fails to
compile), the script automatically falls back to Track C to try generating
a custom AI patch for the same warning in the same cycle.
"""

import argparse
import dataclasses

import json
import logging
from pathlib import Path
import re
import shlex
import subprocess
import sys
from typing import Any, Literal, Sequence

# Global Configuration
MAX_ITERATIONS = 20

_CLIPPY_ERROR_FILE_RE = re.compile(r"[^ ]*\.checkJson\.error")


@dataclasses.dataclass
class ClippyIssue:
    """Represents a single Clippy diagnostic issue.

    Attributes:
      file: Relative path to the file.
      line_start: Starting line number (1-indexed).
      line_end: Ending line number (1-indexed).
      byte_start: Starting byte offset in the file (0-indexed).
      byte_end: Ending byte offset in the file (0-indexed).
      replacement: The compiler-suggested replacement string, if any.
      applicability: Compiler's confidence (e.g., "MachineApplicable").
      lint_type: The name of the Clippy lint rule.
      rendered_error: The raw compiler diagnostic output.
    """

    file: str
    line_start: int
    line_end: int
    byte_start: int
    byte_end: int
    replacement: str | None
    applicability: str
    lint_type: str
    rendered_error: str


def _find_android_root(start_path: Path | None = None) -> Path | None:
    """Searches up the directory tree to find the Android root (.repo)."""
    curr = (start_path or Path.cwd()).resolve()
    while True:
        if (curr / ".repo").is_dir():
            return curr
        parent = curr.parent
        if parent == curr:  # Reached filesystem root
            break
        curr = parent
    return None


def _run_rust_autofixer(
    android_root: Path,
    target_product: str,
    autofixer_dir: Path,
) -> None:
    """Runs the Rust-based clippy autofixer (Track A) located in the parent directory.

    This resolves all safe ("MachineApplicable") compiler warnings first,
    cleaning up the codebase before we attempt Gemini-based fixes.
    """
    logging.info("Invoking the original Rust clippy autofixer for Track A...")
    cargo_toml_path = autofixer_dir.parent / "Cargo.toml"
    cmd = (
        "cargo",
        "run",
        "--manifest-path",
        str(cargo_toml_path),
        "--",
        str(android_root),
        "--target-product",
        target_product,
    )
    try:
        subprocess.run(cmd, stdin=subprocess.DEVNULL, check=True)
    except (subprocess.SubprocessError, ValueError) as e:
        raise RuntimeError("Could not run clippy autofixer.") from e


def _run_build(
    android_root: Path,
    target_product: str,
    timeout_seconds: int = 600,
) -> tuple[bool, str, str]:
    """Runs Soong build to compile the Rust target and collects compilation logs.

    This is called after every individual Track B and Track C fix. We compile the
    codebase immediately to verify if the applied change was safe. If compilation
    fails, the change is reverted.
    """
    logging.info("Running incremental Clippy compilation...")
    cmd = (
        "build/soong/soong_ui.bash",
        "--make-mode",
        f"TARGET_PRODUCT={target_product}",
        "TARGET_RELEASE=trunk_staging",
        "TARGET_BUILD_VARIANT=userdebug",
        "-k",
        "rustClippyJson",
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

    # Write the compile output to out/error.log
    error_log_path = android_root / "out/error.log"
    error_log_path.parent.mkdir(parents=True, exist_ok=True)
    error_log_path.write_text(res.stdout + res.stderr, encoding="utf-8")

    return res.returncode == 0, res.stdout, res.stderr


def _parse_diagnostics(android_root: Path) -> list[ClippyIssue]:
    """Parses clippy diagnostic warnings from out/clippy.json."""
    error_log_path = android_root / "out/error.log"
    if not error_log_path.is_file():
        return []

    content = error_log_path.read_text(encoding="utf-8")

    # Match all *.checkJson.error files in build intermediates referenced in the log
    error_files = set(_CLIPPY_ERROR_FILE_RE.findall(content))

    unique_issues = []
    seen = set()

    for file_path_str in error_files:
        abs_path = android_root / file_path_str
        if not abs_path.exists():
            continue

        # Parse each diagnostic file line-by-line
        try:
            lines = abs_path.read_text(encoding="utf-8").splitlines()
        except OSError:
            logging.warning(f"Failed to read checkJson.error file: {abs_path}")
            continue

        for line in lines:
            if not line.strip():
                continue
            try:
                diag = json.loads(line)
            except json.JSONDecodeError as e:
                logging.warning(f"Skipping malformed diagnostic line: {e}")
                continue

            if diag is None or diag.get("$message_type") != "diagnostic":
                continue

            code_obj = diag.get("code")
            if not code_obj:
                continue

            lint_type = code_obj.get("code")
            rendered_error = diag.get("rendered", "")

            # Gather all warning spans and recommended replacements for this diagnostic
            spans_to_process = []

            # 1. First, check if there are compiler-suggested replacements (Track B)
            for child in diag.get("children", []):
                if child.get("level") == "help":
                    for span in child.get("spans", []):
                        rep = span.get("suggested_replacement")
                        if rep is not None:
                            spans_to_process.append(
                                (
                                    span,
                                    rep,
                                    span.get("suggestion_applicability"),
                                )
                            )

            # 2. If no compiler suggestions, fallback to primary warning locations (Track C)
            if not spans_to_process:
                for span in diag.get("spans", []):
                    spans_to_process.append((span, None, "None"))

            # 3. Process the collected spans and construct deduplicated issue entries
            for span, rep, applicability in spans_to_process:
                file_name = span.get("file_name")
                if not file_name or file_name.startswith(
                    "out/soong/.intermediates"
                ):
                    continue

                # Unique key to deduplicate identical warnings compiled for different targets
                key = (file_name, span.get("byte_start"), span.get("byte_end"))
                if key not in seen:
                    seen.add(key)
                    unique_issues.append(
                        ClippyIssue(
                            file=file_name,
                            line_start=span.get("line_start"),
                            line_end=span.get("line_end"),
                            byte_start=span.get("byte_start"),
                            byte_end=span.get("byte_end"),
                            replacement=rep,
                            applicability=applicability,
                            lint_type=lint_type,
                            rendered_error=rendered_error,
                        )
                    )

    # Sort issues in reverse order (bottom-to-top) by byte start offsets
    unique_issues.sort(key=lambda x: x.byte_start, reverse=True)
    return unique_issues


def _apply_fix(
    android_root: Path,
    file_path: Path,
    byte_start: int | None = None,
    byte_end: int | None = None,
    replacement: str | None = None,
    line_start: int | None = None,
    search_text: str | None = None,
    replace_text: str | None = None,
) -> bool:
    """Applies a patch to a file using either byte offsets or search/replace logic.

    All file operations are performed as raw binary bytes. This is required
    because Clippy JSON diagnostics specify warning locations as raw byte
    offsets. Working with binary bytes keeps index alignments 1-to-1 and
    prevents multi-byte Unicode characters from shifting positions.

    Additionally, diagnostics are processed bottom-up (sorted in reverse order
    by byte offset). This ensures that applying a patch lower in the file does
    not shift the byte offsets of warnings located higher up in the same file.
    """
    abs_path = (android_root / file_path).resolve()
    if not abs_path.is_relative_to(android_root.resolve()):
        logging.error(f"Unsafe file path detected: {file_path}")
        return False

    if not abs_path.exists():
        return False

    # --- Track B: Byte Slicing ---
    if (
        byte_start is not None
        and byte_end is not None
        and replacement is not None
    ):
        logging.info(
            f"Applying byte patch to {file_path} at bytes {byte_start}:{byte_end}"
        )
        with abs_path.open("rb") as f:
            content = f.read()
        new_content = (
            content[:byte_start]
            + replacement.encode("utf-8")
            + content[byte_end:]
        )
        with abs_path.open("wb") as f:
            f.write(new_content)
        return True

    # --- Track C: Search and Replace ---
    elif search_text is not None and replace_text is not None:
        search_bytes = search_text.encode("utf-8")
        replace_bytes = replace_text.encode("utf-8")

        with abs_path.open("rb") as f:
            content_bytes = f.read()

        occurrences = content_bytes.count(search_bytes)

        # Strategy 1: Unique global match
        if occurrences == 1:
            new_content = content_bytes.replace(search_bytes, replace_bytes, 1)
            with abs_path.open("wb") as f:
                f.write(new_content)
            logging.info(
                f"Successfully applied custom patch globally in {file_path}"
            )
            return True

        # Strategy 2: Vicinity-based window search (using binary .find())
        if line_start is not None:
            lines = content_bytes.splitlines(keepends=True)
            window_start = max(0, line_start - 1 - 50)
            window_end = min(len(lines), line_start - 1 + 50)

            # Grab the window bytes and find the substring index
            window_bytes = b"".join(lines[window_start:window_end])
            idx = window_bytes.find(search_bytes)

            if idx != -1:
                # Calculate the absolute file byte offset
                start_offset = len(b"".join(lines[:window_start])) + idx
                end_offset = start_offset + len(search_bytes)

                # Apply byte slice replacement
                new_content = (
                    content_bytes[:start_offset]
                    + replace_bytes
                    + content_bytes[end_offset:]
                )
                with abs_path.open("wb") as f:
                    f.write(new_content)
                logging.info(
                    f"Successfully applied custom window patch in {file_path}"
                )
                return True

        logging.warning(
            f"Could not resolve search block in {file_path} (duplicates or"
            " mismatch)"
        )
        return False

    return False


def _revert_file(android_root: Path, file_path: Path) -> None:
    """Reverts a file to its git HEAD state if verification failed."""
    abs_path = android_root / file_path
    file_dir = abs_path.parent
    cmd = ("git", "checkout", "HEAD", "--", abs_path.name)
    logging.info("Running command: %s", shlex.join(cmd))
    subprocess.run(
        cmd,
        cwd=str(file_dir),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )


def _record_rejection(
    android_root: Path, issue: ClippyIssue, reason: str
) -> None:
    """Appends a rejected fix details directly to out/rejected_fixes.jsonl on disk."""
    report_path = android_root / "out/rejected_fixes.jsonl"

    entry = {
        "file": issue.file,
        "line": issue.line_start,
        "byte_start": issue.byte_start,
        "byte_end": issue.byte_end,
        "replacement": issue.replacement,
        "reason": reason,
        "lint_type": issue.lint_type,
    }

    report_path.parent.mkdir(parents=True, exist_ok=True)
    with report_path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")
    logging.info(f"Recorded rejection in {report_path}")


def _query_gemini(
    issue: ClippyIssue,
    file_content: str,
    track: Literal["review", "autofix"],
    autofixer_dir: Path,
    skill_content: str | None = None,
) -> dict[str, Any] | None:
    """Formats prompt, queries Gemini via Jetski CLI, and parses the JSON response."""
    filename = "review_prompt.md" if track == "review" else "autofix_prompt.md"
    prompt_path = autofixer_dir / "prompts" / filename

    # 1. Read and format prompt template
    try:
        template = prompt_path.read_text(encoding="utf-8")
        prompt = template.format(
            file_path=issue.file,
            lint_type=issue.lint_type,
            rendered_error=issue.rendered_error,
            line_start=issue.line_start,
            byte_start=issue.byte_start,
            byte_end=issue.byte_end,
            file_content=file_content,
            replacement=issue.replacement,
        )
        if skill_content:
            prompt += (
                "\n\nAdditional System Guidelines (loaded from SKILL.md):\n"
                f"{skill_content}"
            )
    except (OSError, ValueError, KeyError) as e:
        logging.error(f"Failed to load or format prompt template: {e}")
        return None

    # 2. Wrap prompt with strict system instructions
    strict_prompt = (
        "You are a coding assistant. You must only read the provided input and"
        " respond immediately in the requested JSON format. You are strictly"
        " restricted from calling tools, executing commands, or performing file"
        " operations. This is a one-turn response.\n\nInput:\n{prompt}"
    )
    cmd = (
        "/google/bin/releases/jetski-devs/tools/cli",
        "--print",
        strict_prompt.format(prompt=prompt),
    )

    # 3. Call Jetski CLI and parse response
    try:
        res = subprocess.run(
            cmd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=True,
            timeout=120,
        )
        response_text = res.stdout

        # Locate and extract the JSON object
        start_idx = response_text.find("{")
        end_idx = response_text.rfind("}")
        if start_idx == -1 or end_idx == -1 or end_idx < start_idx:
            logging.error(
                f"Failed to locate JSON object in response: {response_text}"
            )
            return None

        json_str = response_text[start_idx : end_idx + 1]
        return json.loads(json_str)

    except (json.JSONDecodeError, ValueError, subprocess.SubprocessError):
        logging.exception("Failed to query or parse Gemini JSON response")
        return None


def _verify_fix(
    android_root: Path,
    target_product: str,
    file_path: Path,
) -> bool:
    """Builds the codebase and checks if the compilation is clean for the file.

    If the build fails due to errors in this file, reverts changes and returns
    False.
    """
    logging.info(f"Re-compiling target to verify changes on {file_path}...")
    compile_success, _, build_stderr = _run_build(android_root, target_product)

    if compile_success:
        logging.info(
            f"Verification check passed! Keeping changes on {file_path}."
        )
        return True

    # Check if compile failure was caused by errors in our file
    escaped_path = re.escape(str(file_path))
    pattern = re.compile(
        rf"^error(?:\[E\d+\])?:.*\n\s*-->\s*{escaped_path}:\d+:\d+",
        re.MULTILINE,
    )
    has_errors = bool(pattern.search(build_stderr))

    if not has_errors:
        logging.info(
            f"Verification check passed! No compiler errors found in {file_path}."
        )
        return True

    # Build failed because of our patch -> Revert
    logging.warning(
        f"Verification failed on {file_path}! Reverting changes..."
    )
    _revert_file(android_root, file_path)
    return False


def _run_track_b_review(
    android_root: Path,
    target_product: str,
    issue: ClippyIssue,
    file_content: str,
    skill_content: str,
    autofixer_dir: Path,
) -> tuple[bool | None, str]:
    """Coordinates Track B review validation strategy."""
    file_path = Path(issue.file)
    logging.info(
        "[Track B: Gemini Review] Reviewing suggestion at"
        f" {file_path}:{issue.line_start}"
    )

    review = _query_gemini(
        issue, file_content, "review", autofixer_dir, skill_content
    )
    if review is None:
        return False, "Failed to get valid response from Gemini in Track B."

    decision = review.get("decision", "reject").lower()
    reason = review.get("reason", "")
    logging.info(f"[Track B] Decision: {decision.upper()} (Reason: {reason})")

    if decision == "approve":
        if _apply_fix(
            android_root,
            file_path,
            byte_start=issue.byte_start,
            byte_end=issue.byte_end,
            replacement=issue.replacement,
        ):
            if _verify_fix(android_root, target_product, file_path):
                return True, ""
            return (
                False,
                "AI approved compiler suggestion but it failed compilation.",
            )
        return False, "Failed to apply Track B byte patch."

    # Decision is "reject" -> Request fallback
    return None, f"AI rejected compiler suggestion. Reason: {reason}"


def _run_track_c_autofix(
    android_root: Path,
    target_product: str,
    issue: ClippyIssue,
    file_content: str,
    skill_content: str,
    autofixer_dir: Path,
) -> tuple[bool, str]:
    """Coordinates Track C custom rewrite strategy."""
    file_path = Path(issue.file)
    logging.info(
        "[Track C: AI Custom Autofix] Requesting rewrite at"
        f" {file_path}:{issue.line_start}"
    )

    autofix_data = _query_gemini(
        issue, file_content, "autofix", autofixer_dir, skill_content
    )
    if autofix_data is None:
        return False, "Failed to get custom rewrite from Gemini."

    target_code = autofix_data.get("target_code")
    replacement_code = autofix_data.get("replacement_code")

    if not target_code or replacement_code is None:
        return False, "Gemini custom rewrite returned invalid format."

    if _apply_fix(
        android_root,
        file_path,
        line_start=issue.line_start,
        search_text=target_code,
        replace_text=replacement_code,
    ):
        if _verify_fix(android_root, target_product, file_path):
            return True, ""
        return False, "AI custom rewrite applied but it failed compilation."

    return False, "Could not apply AI patch: target block not found."


def _run_single_cycle(
    android_root: Path,
    target_product: str,
    dry_run: bool,
    file_filter: str | None,
    skill_content: str,
    attempted_issues: set[tuple[str, int, str]],
    autofixer_dir: Path,
) -> bool | None:
    """Executes a single cycle of compile, parse, review, and patch."""
    # Compile codebase
    success, stdout, stderr = _run_build(android_root, target_product)
    if success:
        logging.info(
            "Build succeeded with no remaining Clippy errors! Pipeline completed."
        )
        return False

    # Parse remaining diagnostic warnings
    issues = _parse_diagnostics(android_root)
    if file_filter:
        issues = [i for i in issues if file_filter in i.file]

    if not issues:
        if file_filter:
            logging.info(
                "No remaining Clippy warnings found for filter '%s'. Complete!",
                file_filter,
            )
            return False
        raise RuntimeError("Could not load clippy diagnostics from build.")

    # Take the first warning
    issue = issues[0]
    file_path = Path(issue.file)

    # Infinite loop detector
    issue_key = (str(file_path), issue.line_start, issue.lint_type)
    if issue_key in attempted_issues:
        logging.warning(
            f"Detected duplicate warning at {file_path}:{issue.line_start} "
            f"({issue.lint_type}) that we failed to fix in a previous cycle. "
            "Skipping to avoid infinite loop."
        )
        if not dry_run:
            _record_rejection(
                android_root,
                issue,
                "Applied fix compiled successfully but failed to satisfy clippy"
                " (warning persisted/re-introduced).",
            )
        return False
    attempted_issues.add(issue_key)

    # Dry-run check
    if dry_run:
        logging.info(
            f"[DRY-RUN] Simulating mitigation for {file_path}:{issue.line_start}..."
        )
        return True

    # Load full file content robustly as bytes first
    abs_path = android_root / file_path
    try:
        file_bytes = abs_path.read_bytes()
        file_content = file_bytes.decode("utf-8", errors="replace")
    except OSError:
        logging.exception(f"Failed to read file {file_path}")
        return False

    # Determine strategies based on compiler suggestion availability
    strategies = []
    if issue.replacement is not None:
        strategies.append(_run_track_b_review)
    strategies.append(_run_track_c_autofix)

    last_failure_reason = "No strategies executed."

    # Execute active strategies in sequence (with automatic fallback)
    try:
        for strategy in strategies:
            strategy_name = (
                "Track B (Compiler Suggestion)"
                if strategy == _run_track_b_review
                else "Track C (AI Custom Rewrite)"
            )
            logging.info(f"Running strategy: {strategy_name}...")
            status, reason = strategy(
                android_root,
                target_product,
                issue,
                file_content,
                skill_content,
                autofixer_dir,
            )
            if status:
                logging.info("AI Autofix cycle succeeded. Issue resolved.")
                return True  # Continue loop
            logging.warning(
                f"{strategy_name} failed: {reason}. Trying next fallback..."
            )
            last_failure_reason = reason
    except RuntimeError as e:
        logging.error(f"Fatal error during loop cycle execution: {e}")
        return False

    # All strategies failed
    logging.warning(f"AI Autofix cycle failed: {last_failure_reason}")
    if not dry_run:
        _record_rejection(android_root, issue, last_failure_reason)
    return False


def _run_loop(
    android_root: Path,
    target_product: str,
    max_iterations: int,
    dry_run: bool,
    autofixer_dir: Path,
    file_filter: str | None = None,
) -> bool:
    """Main loop executing step-by-step Clippy fixes and verifications."""
    # Load skills.md guidelines once at startup
    skill_path = (
        android_root
        / "vendor"
        / "unbundled_google"
        / "tools"
        / "gemini-utils"
        / "skills"
        / "rust"
        / "rust-clippy-lint-autofix"
        / "SKILL.md"
    )
    if not skill_path.exists():
        logging.error(f"Required skills file not found at: {skill_path}")
        return False

    try:
        skill_content = skill_path.read_text(encoding="utf-8")
    except OSError:
        logging.exception(f"Failed to read required skill file {skill_path}")
        return False

    # 1. Clear previous run's rejection report log
    report_path = android_root / "out" / "rejected_fixes.jsonl"
    try:
        report_path.unlink(missing_ok=True)
    except OSError:
        logging.warning(
            f"Failed to clear previous rejection log at {report_path}"
        )

    # 2. Run the Rust autofixer first (Track A) to clean up all safe warnings
    if not dry_run:
        _run_rust_autofixer(android_root, target_product, autofixer_dir)

    attempted_issues = set()

    # 2. Main loop for Track B/C (Gemini reviews and autofixes)
    for i in range(1, max_iterations + 1):
        logging.info(
            f"=== Starting AI Autofix Loop Cycle {i}/{max_iterations} ==="
        )

        continue_loop = _run_single_cycle(
            android_root,
            target_product,
            dry_run,
            file_filter,
            skill_content,
            attempted_issues,
            autofixer_dir,
        )
        if not continue_loop:
            break

    # 3. Final verification: check if any warnings remain on disk
    remaining_issues = _parse_diagnostics(android_root)
    return not remaining_issues


def _parse_args(argv: Sequence[str]) -> argparse.Namespace:
    """Parses command-line arguments."""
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
        "--target-product",
        default="aosp_cf_x86_64_phone",
        help="Android target product to compile.",
    )
    parser.add_argument(
        "--max-iterations",
        type=int,
        default=MAX_ITERATIONS,
        help="Maximum number of AI fix cycles to run.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run diagnostics without applying fixes.",
    )
    parser.add_argument(
        "--file-filter",
        help=(
            "Only process files whose path contains this text. "
            "Matches any part of the path, so you can pass just "
            "a filename or a folder name. Include parent folders "
            "only if you need to distinguish between folders with the "
            "same name."
        ),
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Enable verbose debug logging output.",
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = _parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s - %(levelname)s - %(message)s",
    )

    android_root = args.android_root

    if android_root:
        android_root = android_root.resolve()
    elif android_root := _find_android_root():
        logging.info(f"Auto-detected Android root: {android_root}")
        android_root = android_root.resolve()
    else:
        logging.error(
            "Could not auto-detect Android root (no .repo directory found in"
            " parents). Please specify it explicitly."
        )
        return 1

    autofixer_dir = Path(__file__).parent.resolve()

    success = _run_loop(
        android_root,
        args.target_product,
        args.max_iterations,
        args.dry_run,
        autofixer_dir,
        args.file_filter,
    )
    return 0 if success else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

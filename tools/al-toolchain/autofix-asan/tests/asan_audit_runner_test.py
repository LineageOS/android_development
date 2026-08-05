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

"""Comprehensive Unit Test Suite for AddressSanitizer Audit Runner Engine."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

# Ensure parent scripts directory is in sys.path
script_dir = (Path(__file__).parent.parent / "scripts").resolve()
if str(script_dir) not in sys.path:
    sys.path.append(str(script_dir))

import asan_audit_runner as runner

SAMPLE_SYMBOLIZED_STACK = """
=================================================================
==12345==ERROR: AddressSanitizer: heap-buffer-overflow on address 0x602000000144 at pc 0x559e8b2f1234 bp 0x7ffd5e321110 sp 0x7ffd5e321108
READ of size 4 at 0x602000000144 thread T0
    #0 0x559e8b2f1234 in DiskInfo::GetPartitionSize() hardware/storage/disk_info/disk_info.cpp:142
    #1 0x559e8b2f5678 in DiskInfoTest_Basic_Test::TestBody() hardware/storage/disk_info/disk_info_test.cpp:45
=================================================================
"""

SAMPLE_TYPE_MISMATCH_STACK = """
=================================================================
==16514==ERROR: AddressSanitizer: new-delete-type-mismatch on 0x787d04096090 in thread T0:
  object passed to delete has wrong type:
  size of the allocated type:   18 bytes;
  size of the deallocated type: 8 bytes.
    #0 0x7c4d10b0ce72 (/system/lib64/libclang_rt.asan-x86_64-android.so+0x101e72)
    #1 0x59392803339b in cros_codecs_hal::createC2ComponentInterfaceFromHelper() hardware/media/c2/Store.cpp:58
=================================================================
"""


def _run_git_command(tmp_path: Path, args: tuple[str, ...]) -> None:
    """Helper to run a git command within the temporary repository."""
    subprocess.run(
        ("git",) + args,
        cwd=str(tmp_path),
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def create_temp_git_repo(tmp_path: Path) -> None:
    """Helper to initialize a real git repository inside a temporary directory."""
    _run_git_command(tmp_path, ("init",))
    _run_git_command(tmp_path, ("config", "user.name", "Test User"))
    _run_git_command(tmp_path, ("config", "user.email", "test@example.com"))


class ASanAuditRunnerEngineTest(unittest.TestCase):
    """Test suite for verifying asan_audit_runner pipeline functions."""

    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.temp_path = Path(self.temp_dir.name).resolve()
        create_temp_git_repo(self.temp_path)

        # Create sample C++ file
        self.test_file = (
            self.temp_path / "hardware/storage/disk_info/disk_info.cpp"
        )
        self.test_file.parent.mkdir(parents=True, exist_ok=True)
        self.file_content = "int x = 10;\nint y = buffer[20];\nint z = 30;\n"
        self.test_file.write_text(self.file_content, encoding="utf-8")
        _run_git_command(self.temp_path, ("add", "."))
        _run_git_command(self.temp_path, ("commit", "-m", "init"))

        # Set up mock prompt templates
        self.prompts_dir = self.temp_path / "prompts"
        self.prompts_dir.mkdir(exist_ok=True)
        (self.prompts_dir / "review_prompt.md").write_text(
            "template", encoding="utf-8"
        )
        (self.prompts_dir / "autofix_prompt.md").write_text(
            "template", encoding="utf-8"
        )

        self.crash_report = runner.ASanCrashReport(
            file_path="hardware/storage/disk_info/disk_info.cpp",
            fault_line=2,
            bug_type="heap-buffer-overflow",
            symbolized_stack=SAMPLE_SYMBOLIZED_STACK,
        )

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    # ==========================================
    # Group 1: Infrastructure & Root Discovery
    # ==========================================
    def test_find_android_root_success(self) -> None:
        """Verify root auto-discovery works by finding .repo folder upwards."""
        project_path = self.temp_path / "foo" / "bar" / "baz"
        project_path.mkdir(parents=True)
        repo_path = self.temp_path / "foo" / "bar" / ".repo"
        repo_path.mkdir()

        root = runner._find_android_root(project_path)
        self.assertEqual(root, self.temp_path / "foo" / "bar")

    def test_find_android_root_failure(self) -> None:
        """Verify returns None if no .repo directory is found in parent tree."""
        root = runner._find_android_root(self.temp_path)
        self.assertIsNone(root)

    @patch.object(subprocess, "run", autospec=True)
    def test_discover_targets(self, mock_run: MagicMock) -> None:
        """Verify target discovery using Go bp_parser JSON output."""
        mock_run.return_value = MagicMock(
            stdout=json.dumps(
                [
                    {
                        "name": "sample_native_test",
                        "path": str(
                            self.temp_path / "hardware/media/c2/Android.bp"
                        ),
                    }
                ]
            ),
            returncode=0,
        )
        with patch.object(Path, "is_dir", return_value=True):
            targets = runner._discover_targets(
                self.temp_path, Path("hardware/media/c2")
            )
            self.assertEqual(len(targets), 1)
            self.assertEqual(targets[0][0], "sample_native_test")

    # ==========================================
    # Group 2: Parsing & Stack Trace Extraction
    # ==========================================
    def test_parse_asan_crash_report_heap_overflow(self) -> None:
        """Verifies parsing of symbolized heap-buffer-overflow stack trace."""
        with patch.object(Path, "is_file", return_value=True):
            report = runner._parse_asan_crash_report(
                self.temp_path, SAMPLE_SYMBOLIZED_STACK
            )
            self.assertIsNotNone(report)
            if report:
                self.assertEqual(
                    report.file_path,
                    "hardware/storage/disk_info/disk_info.cpp",
                )
                self.assertEqual(report.fault_line, 142)
                self.assertEqual(report.bug_type, "heap-buffer-overflow")

    def test_parse_asan_crash_report_type_mismatch(self) -> None:
        """Verifies parsing of new-delete-type-mismatch ASan error."""
        with patch.object(Path, "is_file", return_value=True):
            report = runner._parse_asan_crash_report(
                self.temp_path, SAMPLE_TYPE_MISMATCH_STACK
            )
            self.assertIsNotNone(report)
            if report:
                self.assertEqual(
                    report.file_path,
                    "hardware/media/c2/Store.cpp",
                )
                self.assertEqual(report.fault_line, 58)
                self.assertEqual(report.bug_type, "new-delete-type-mismatch")

    def test_extract_failure_error_snippet(self) -> None:
        """Verifies extraction of key error lines from test output."""
        log_output = """
    Summary: 1 test run.
    [  FAILED  ] SpatializerHalTest.BasicTest (10 ms)
    EXPECT_EQ(status, OK) failed
    Report an issue: http://go/test
    """
        snippet = runner._extract_failure_error_snippet(log_output)
        self.assertIn("[  FAILED  ] SpatializerHalTest.BasicTest", snippet)
        self.assertIn("EXPECT_EQ(status, OK) failed", snippet)

    # ==========================================
    # Group 3: File Editing & Patch Application
    # ==========================================
    def test_apply_fix_unique_match(self) -> None:
        """Verifies exact 1-to-1 code replacement in target source file."""
        file_path = Path("sample.cpp")
        abs_file = self.temp_path / file_path
        abs_file.write_text(self.file_content, encoding="utf-8")

        success = runner._apply_fix(
            android_root=self.temp_path,
            file_path=file_path,
            fault_line=2,
            target_code="int y = buffer[20];",
            replacement_code="int y = (20 < buffer.size()) ? buffer[20] : 0;",
        )
        self.assertTrue(success)

        new_content = abs_file.read_text(encoding="utf-8")
        self.assertIn(
            "int y = (20 < buffer.size()) ? buffer[20] : 0;", new_content
        )
        self.assertNotIn("int y = buffer[20];", new_content)

    def test_apply_fix_window_match(self) -> None:
        """Verifies line-window bounded code replacement when duplicate lines exist."""
        file_path = Path("sample_duplicate.cpp")
        abs_file = self.temp_path / file_path

        lines = ["int val = 0;\n"] * 100
        lines[50] = "int target_var = buffer[idx];\n"
        lines[80] = "int target_var = buffer[idx];\n"
        abs_file.write_text("".join(lines), encoding="utf-8")

        success = runner._apply_fix(
            android_root=self.temp_path,
            file_path=file_path,
            fault_line=51,
            target_code="int target_var = buffer[idx];",
            replacement_code="int target_var = safe_get(buffer, idx);",
        )
        self.assertTrue(success)

        new_lines = abs_file.read_text(encoding="utf-8").splitlines()
        self.assertEqual(
            new_lines[50], "int target_var = safe_get(buffer, idx);"
        )
        self.assertEqual(new_lines[80], "int target_var = buffer[idx];")

    def test_apply_fix_not_found(self) -> None:
        """Verifies handling when target_code block does not exist in file."""
        file_path = Path("missing.cpp")
        abs_file = self.temp_path / file_path
        abs_file.write_text("int a = 1;\nint b = 2;\n", encoding="utf-8")

        success = runner._apply_fix(
            android_root=self.temp_path,
            file_path=file_path,
            fault_line=1,
            target_code="non_existent_code();",
            replacement_code="noop();",
        )
        self.assertFalse(success)

    def test_record_rejection(self) -> None:
        """Verifies appending JSON line rejection records to out/asan_rejections.jsonl."""
        runner._record_rejection(
            self.temp_path,
            target_name="SpatializerHalTest",
            file_path="hardware/media/spatializer.cpp",
            fault_line=42,
            reason="Reviewer rejected patch for line count overreach.",
        )

        rejection_file = self.temp_path / "out/asan_rejections.jsonl"
        self.assertTrue(rejection_file.exists())
        lines = rejection_file.read_text(encoding="utf-8").splitlines()
        self.assertEqual(len(lines), 1)

        entry = json.loads(lines[0])
        self.assertEqual(entry["target"], "SpatializerHalTest")
        self.assertEqual(entry["line"], 42)
        self.assertEqual(
            entry["reason"],
            "Reviewer rejected patch for line count overreach.",
        )

    # ==========================================
    # Group 4: Gemini API Mocking & Strategy
    # ==========================================
    def test_is_oscillating_patch(self) -> None:
        """Verifies detection of repeating or reversing patch cycles."""
        seen: set[tuple[str, str, str]] = set()
        file_path = "foo.cpp"
        target = "int a = 1;"
        replacement = "int a = 2;"

        # First patch -> not oscillating
        is_osc = runner._is_oscillating_patch(
            file_path, target, replacement, seen
        )
        self.assertFalse(is_osc)

        # Repeating patch -> oscillating
        is_osc_repeat = runner._is_oscillating_patch(
            file_path, target, replacement, seen
        )
        self.assertTrue(is_osc_repeat)

        # Reversing patch -> oscillating
        is_osc_reverse = runner._is_oscillating_patch(
            file_path, replacement, target, seen
        )
        self.assertTrue(is_osc_reverse)

    @patch.object(subprocess, "run", autospec=True)
    def test_query_gemini_json_success(self, mock_run: MagicMock) -> None:
        """Verify valid JSON inside markdown blocks are parsed successfully."""
        mock_run.return_value = MagicMock(
            stdout='```json\n{"decision": "approve", "reason": "looks safe"}\n```',
            returncode=0,
        )
        ctx = runner.AuditContext(
            android_root=self.temp_path,
            target_product="cf_x86_64_desktop",
            build_variant="userdebug",
            prompts_dir=self.prompts_dir,
            gemini_cli_path=Path("/mock/path/to/cli"),
        )
        self.assertEqual(ctx.target_product, "cf_x86_64_desktop")
        self.assertEqual(ctx.build_variant, "userdebug")
        result = runner._query_gemini(
            crash=self.crash_report,
            file_content=self.file_content,
            track="review",
            ctx=ctx,
        )
        self.assertIsNotNone(result)
        if result:
            self.assertEqual(result["decision"], "approve")

    def test_parse_args(self) -> None:
        """Verifies CLI argument parsing default values and custom flags."""
        args = runner._parse_args(
            [
                "--dir",
                "hardware/media/c2",
                "--dry-run",
                "--gemini-cli-path",
                "/custom/path/to/cli",
            ]
        )
        self.assertEqual(args.dir, Path("hardware/media/c2"))
        self.assertTrue(args.dry_run)
        self.assertEqual(args.target_product, "cf_x86_64_desktop")
        self.assertEqual(args.gemini_cli_path, Path("/custom/path/to/cli"))


if __name__ == "__main__":
    unittest.main()

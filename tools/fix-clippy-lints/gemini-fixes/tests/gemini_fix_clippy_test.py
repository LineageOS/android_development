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

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch

# Add script directory to sys.path
script_dir = Path(__file__).parent.parent.resolve()
if str(script_dir) not in sys.path:
    sys.path.append(str(script_dir))

import gemini_fix_clippy


def _run_git_command(tmp_path: Path, args: tuple[str, ...]) -> None:
    """Helper to run a git command within the temporary git repository."""
    subprocess.run(
        ("git",) + args,
        cwd=tmp_path,
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def create_temp_git_repo(tmp_path: Path) -> None:
    """Helper to initialize a real git repository inside a temporary directory."""
    _run_git_command(tmp_path, ("init",))
    # Configure local dummy git user identity so that git commit commands
    # succeed in clean test/build environments without a global git config.
    _run_git_command(tmp_path, ("config", "user.name", "Test User"))
    _run_git_command(tmp_path, ("config", "user.email", "test@example.com"))


class GeminiFixClippyTest(unittest.TestCase):

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.temp_path = Path(self.temp_dir.name).resolve()
        create_temp_git_repo(self.temp_path)

        # Create and commit a default clean Rust source file
        self.test_file = self.temp_path / "src" / "lib.rs"
        self.test_file.parent.mkdir(parents=True, exist_ok=True)
        self.file_content = "fn main() {\n    let mut lock_addr = 4000;\n}"
        self.test_file.write_text(self.file_content, encoding="utf-8")

        _run_git_command(self.temp_path, ("add", "src/lib.rs"))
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

        # Initialize a default clippy issue pointing to our file
        self.issue = gemini_fix_clippy.ClippyIssue(
            file="src/lib.rs",
            line_start=2,
            line_end=2,
            byte_start=16,
            byte_end=41,
            replacement="let lock_addr = 4000;",
            applicability="MaybeIncorrect",
            lint_type="clippy::unnecessary_sort_by",
            rendered_error="",
        )

    def tearDown(self):
        self.temp_dir.cleanup()

    # ==========================================
    # Group 1: Infrastructure & Discovery
    # ==========================================

    def test_find_android_root_success(self):
        """Verify root auto-discovery works by finding .repo folder upwards."""
        repo_path = self.temp_path / "foo" / ".repo"
        repo_path.mkdir(parents=True)
        root = gemini_fix_clippy._find_android_root(repo_path / "bar")
        self.assertEqual(root, repo_path.parent)

    def test_find_android_root_failure(self):
        """Verify returns None if no .repo directory is found in parent tree."""
        root = gemini_fix_clippy._find_android_root(self.temp_path)
        self.assertIsNone(root)

    # ==========================================
    # Group 2: Parsing & Slicing Logic
    # ==========================================

    @patch.object(gemini_fix_clippy, "_run_build", autospec=True)
    def test_has_compile_errors(self, mock_build):
        """Verify regex check matches compilation errors only for our target file."""
        # Case 1: Compile error in our file -> verify returns False (verification fails)
        mock_build.return_value = (
            False,
            "",
            "error[E0308]: mismatched types\n  --> src/lib.rs:1:1",
        )
        status = gemini_fix_clippy._verify_fix(
            self.temp_path, "fake_product", Path("src/lib.rs")
        )
        self.assertFalse(status)

        # Case 2: Compile error in another file -> verify returns True (ignores it)
        mock_build.return_value = (
            False,
            "",
            "error[E0308]: mismatched types\n  --> src/other.rs:1:1",
        )
        status = gemini_fix_clippy._verify_fix(
            self.temp_path, "fake_product", Path("src/lib.rs")
        )
        self.assertTrue(status)

    def test_apply_patch_binary_offsets(self):
        """Verify that writing replacements at raw byte offsets preserves code."""
        success = gemini_fix_clippy._apply_fix(
            self.temp_path,
            Path("src/lib.rs"),
            byte_start=16,
            byte_end=41,
            replacement="let lock_addr = 4000;",
        )
        self.assertTrue(success)
        updated_content = self.test_file.read_text(encoding="utf-8")
        self.assertEqual(
            updated_content, "fn main() {\n    let lock_addr = 4000;\n}"
        )

    def test_apply_search_replace_patch_vicinity(self):
        """Verify Track C search-and-replace updates only lines in 100-line vicinity."""
        lines = [f"// line {i}" for i in range(1, 120)]
        lines[79] = "let mut lock_addr = 4000; // target line"
        self.test_file.write_text("\n".join(lines), encoding="utf-8")

        success = gemini_fix_clippy._apply_fix(
            self.temp_path,
            Path("src/lib.rs"),
            line_start=80,
            search_text="let mut lock_addr = 4000; // target line",
            replace_text="let lock_addr = 4000; // replaced",
        )
        self.assertTrue(success)
        updated_lines = self.test_file.read_text(encoding="utf-8").splitlines()
        self.assertEqual(
            updated_lines[79], "let lock_addr = 4000; // replaced"
        )

    def test_parse_diagnostics_success(self):
        """Verify clippy diagnostics are parsed and sorted bottom-up."""
        out_dir = self.temp_path / "out"
        out_dir.mkdir(exist_ok=True)

        issue_1 = {
            "$message_type": "diagnostic",
            "code": {"code": "clippy::unnecessary_sort_by"},
            "spans": [{"file_name": "src/lib.rs", "byte_start": 50}],
        }
        issue_2 = {
            "$message_type": "diagnostic",
            "code": {"code": "clippy::explicit_counter_loop"},
            "spans": [{"file_name": "src/lib.rs", "byte_start": 120}],
        }

        (out_dir / "test.checkJson.error").write_text(
            json.dumps(issue_1) + "\n" + json.dumps(issue_2) + "\n",
            encoding="utf-8",
        )
        (out_dir / "error.log").write_text(
            "FAILED: out/test.checkJson.error\n", encoding="utf-8"
        )

        issues = gemini_fix_clippy._parse_diagnostics(self.temp_path)
        self.assertEqual(len(issues), 2)
        self.assertEqual(issues[0].byte_start, 120)
        self.assertEqual(issues[1].byte_start, 50)

    # ==========================================
    # Group 3: Gemini API Mocking
    # ==========================================

    @patch.object(subprocess, "run", autospec=True)
    def test_query_gemini_json_success(self, mock_run):
        """Verify valid JSON inside markdown blocks are parsed successfully."""
        mock_run.return_value = MagicMock(
            stdout='```json\n{"decision": "approve", "reason": "looks safe"}\n```',
            returncode=0,
        )
        result = gemini_fix_clippy._query_gemini(
            issue=self.issue,
            file_content="fn main() {}",
            track="review",
            autofixer_dir=self.temp_path,
        )
        self.assertIsNotNone(result)
        self.assertEqual(result["decision"], "approve")

    @patch.object(subprocess, "run", autospec=True)
    def test_query_gemini_json_malformed_data(self, mock_run):
        """Verify conversational text returned by Gemini returns None safely."""
        mock_run.return_value = MagicMock(
            stdout="Sure! I can help. Here is the JSON: malformed",
            returncode=0,
        )
        result = gemini_fix_clippy._query_gemini(
            issue=self.issue,
            file_content="fn main() {}",
            track="review",
            autofixer_dir=self.temp_path,
        )
        self.assertIsNone(result)

    # ==========================================
    # Group 4: Strategy Coordination
    # ==========================================

    @patch.object(gemini_fix_clippy, "_run_build", autospec=True)
    @patch.object(gemini_fix_clippy, "_query_gemini", autospec=True)
    def test_run_track_b_review_approve(self, mock_query, mock_build):
        """Verify Track B review approvals apply fixes and return True."""
        mock_query.return_value = {
            "decision": "approve",
            "reason": "looks correct",
        }
        mock_build.return_value = (True, "", "")

        status, _ = gemini_fix_clippy._run_track_b_review(
            android_root=self.temp_path,
            target_product="fake_product",
            issue=self.issue,
            file_content=self.file_content,
            skill_content="",
            autofixer_dir=self.temp_path,
        )
        self.assertTrue(status)
        self.assertEqual(
            self.test_file.read_text(encoding="utf-8"),
            "fn main() {\n    let lock_addr = 4000;\n}",
        )

    @patch.object(gemini_fix_clippy, "_query_gemini", autospec=True)
    def test_run_track_b_review_reject(self, mock_query):
        """Verify Track B review rejections leave file unchanged and return False."""
        mock_query.return_value = {"decision": "reject", "reason": "unsafe"}

        status, reason = gemini_fix_clippy._run_track_b_review(
            android_root=self.temp_path,
            target_product="fake_product",
            issue=self.issue,
            file_content=self.file_content,
            skill_content="",
            autofixer_dir=self.temp_path,
        )
        self.assertFalse(status)
        self.assertIn("AI rejected compiler suggestion", reason)
        self.assertEqual(
            self.test_file.read_text(encoding="utf-8"), self.file_content
        )

    @patch.object(gemini_fix_clippy, "_run_build", autospec=True)
    @patch.object(gemini_fix_clippy, "_query_gemini", autospec=True)
    def test_run_track_c_autofix_success(self, mock_query, mock_build):
        """Verify Track C strategy applies custom rewrites and compiles successfully."""
        mock_query.return_value = {
            "target_code": "let mut lock_addr = 4000;",
            "replacement_code": "let lock_addr = 4000; // custom",
        }
        mock_build.return_value = (True, "", "")
        self.issue.replacement = None

        status, _ = gemini_fix_clippy._run_track_c_autofix(
            android_root=self.temp_path,
            target_product="fake_product",
            issue=self.issue,
            file_content=self.file_content,
            skill_content="",
            autofixer_dir=self.temp_path,
        )
        self.assertTrue(status)
        self.assertEqual(
            self.test_file.read_text(encoding="utf-8"),
            "fn main() {\n    let lock_addr = 4000; // custom\n}",
        )

    @patch.object(gemini_fix_clippy, "_run_build", autospec=True)
    @patch.object(gemini_fix_clippy, "_query_gemini", autospec=True)
    def test_run_track_c_autofix_compile_failure(self, mock_query, mock_build):
        """Verify Track C strategy reverts changes and returns False on compiler failures."""
        mock_query.return_value = {
            "target_code": "let mut lock_addr = 4000;",
            "replacement_code": "let lock_addr = 4000; // broken",
        }
        mock_build.return_value = (
            False,
            "",
            "error[E0425]: cannot find value\n  --> src/lib.rs:2:5",
        )
        self.issue.replacement = None

        status, _ = gemini_fix_clippy._run_track_c_autofix(
            android_root=self.temp_path,
            target_product="fake_product",
            issue=self.issue,
            file_content=self.file_content,
            skill_content="",
            autofixer_dir=self.temp_path,
        )
        self.assertFalse(status)
        self.assertEqual(
            self.test_file.read_text(encoding="utf-8"), self.file_content
        )


if __name__ == "__main__":
    unittest.main()

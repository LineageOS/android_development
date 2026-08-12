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

"""Unit Test Suite for AddressSanitizer Audit Runner (Infrastructure Outline).

Tests base infrastructure components of `asan_audit_runner.py`:
- Android repo root discovery (`_find_android_root`)
- Blueprint test target discovery (`_discover_targets`)
- CLI argument parsing (`_parse_args`)
"""

from pathlib import Path
import sys
import tempfile
import unittest

# Add script directory to sys.path
script_dir = Path(__file__).parent.parent.resolve()
if str(script_dir) not in sys.path:
    sys.path.append(str(script_dir / "scripts"))

import asan_audit_runner as runner


# N.B., lightly reviewed, but vibecoded tests
class ASanAuditRunnerInfraTest(unittest.TestCase):
    """Test suite for verifying asan_audit_runner infrastructure functions."""

    def test_find_android_root_success(self) -> None:
        """Verify root auto-discovery works by finding .repo folder upwards."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir).resolve()
            project_path = tmp_path / "foo" / "bar" / "baz"
            project_path.mkdir(parents=True)
            repo_path = tmp_path / "foo" / "bar" / ".repo"
            repo_path.mkdir()

            root = runner._find_android_root(project_path)
            self.assertEqual(root, tmp_path / "foo" / "bar")

    def test_find_android_root_failure(self) -> None:
        """Verify returns None if no .repo directory is found in parent tree."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = Path(tmp_dir).resolve()
            project_path = tmp_path / "foo" / "bar" / "baz"
            project_path.mkdir(parents=True)

            root = runner._find_android_root(project_path)
            self.assertIsNone(root)

    def test_discover_targets(self) -> None:
        """Verifies target discovery using Go bp_parser JSON output."""
        android_root = runner._find_android_root()
        self.assertIsNotNone(android_root)
        if android_root:
            targets = runner._discover_targets(
                android_root, Path("vendor/google/desktop")
            )
            self.assertGreater(len(targets), 0)
            target_names = [t[0] for t in targets]
            self.assertIn(
                "android.hardware.media.c2-cros-codecs-lib-test", target_names
            )

    def test_parse_args(self) -> None:
        """Verifies CLI argument parsing default values."""
        args = runner._parse_args(
            ["--dir", "vendor/google/desktop", "--dry-run"]
        )
        self.assertEqual(args.dir, Path("vendor/google/desktop"))
        self.assertTrue(args.dry_run)
        self.assertEqual(args.target_product, "cf_x86_64_desktop")


if __name__ == "__main__":
    unittest.main()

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

import os
import sys
import unittest

# Add the directory containing repo_pull to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from repo_pull import ChangeList


class TestChangeList(unittest.TestCase):

    def test_init_with_http(self):
        project = "my/project"
        fetch = {
            "http": {
                "url": "http://example.com/my/project",
                "ref": "refs/changes/1/1/1",
            }
        }
        commit_sha1 = "12345"
        commit = {"parents": []}
        change_list = {"_number": 1, "branch": "main"}

        cl = ChangeList(project, fetch, commit_sha1, commit, change_list)

        self.assertEqual(cl.project, project)
        self.assertEqual(cl.number, 1)
        self.assertEqual(cl.branch, "main")
        self.assertEqual(cl.fetch_url, "http://example.com/my/project")
        self.assertEqual(cl.fetch_ref, "refs/changes/1/1/1")

    def test_init_with_repo_no_gerrit_url(self):
        project = "my/project"
        fetch = {"repo": {"url": "my/project", "ref": "refs/changes/1/1/1"}}
        commit_sha1 = "12345"
        commit = {"parents": []}
        change_list = {"_number": 1, "branch": "main"}

        cl = ChangeList(project, fetch, commit_sha1, commit, change_list)

        self.assertEqual(cl.fetch_url, "my/project")

    def test_init_with_repo_and_gerrit_url(self):
        project = "my/project"
        fetch = {"repo": {"url": "my/project", "ref": "refs/changes/1/1/1"}}
        commit_sha1 = "12345"
        commit = {"parents": []}
        change_list = {"_number": 1, "branch": "main"}
        gerrit_url = "https://gerrit.example.com"

        cl = ChangeList(
            project, fetch, commit_sha1, commit, change_list, gerrit_url
        )

        self.assertEqual(cl.fetch_url, "https://gerrit.example.com/my/project")

    def test_init_with_repo_and_gerrit_url_trailing_slash(self):
        project = "my/project"
        fetch = {"repo": {"url": "my/project", "ref": "refs/changes/1/1/1"}}
        commit_sha1 = "12345"
        commit = {"parents": []}
        change_list = {"_number": 1, "branch": "main"}
        gerrit_url = "https://gerrit.example.com/"

        cl = ChangeList(
            project, fetch, commit_sha1, commit, change_list, gerrit_url
        )

        self.assertEqual(cl.fetch_url, "https://gerrit.example.com/my/project")

    def test_init_unknown_protocol(self):
        project = "my/project"
        fetch = {
            "ftp": {
                "url": "ftp://example.com/my/project",
                "ref": "refs/changes/1/1/1",
            }
        }
        commit_sha1 = "12345"
        commit = {"parents": []}
        change_list = {"_number": 1, "branch": "main"}

        with self.assertRaises(ValueError) as cm:
            ChangeList(project, fetch, commit_sha1, commit, change_list)
        self.assertIn("unknown fetch protocols", str(cm.exception))


if __name__ == "__main__":
    unittest.main()

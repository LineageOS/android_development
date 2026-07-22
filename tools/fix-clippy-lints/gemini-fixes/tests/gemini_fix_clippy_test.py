# N.B., lightly reviewed, but vibecoded tests
import pathlib
import sys
import tempfile
import unittest

# Add script directory to sys.path
script_dir = pathlib.Path(__file__).parent.parent.resolve()
if str(script_dir) not in sys.path:
    sys.path.append(str(script_dir))

import gemini_fix_clippy


class GeminiFixClippyInfraTest(unittest.TestCase):

    def test_find_android_root_success(self):
        """Verify root auto-discovery works by finding .repo folder upwards."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = pathlib.Path(tmp_dir).resolve()

            # Create directory structure: tmp_dir/foo/bar/baz
            project_path = tmp_path / "foo" / "bar" / "baz"
            project_path.mkdir(parents=True)

            # Create the .repo directory at tmp_dir/foo/bar/.repo
            repo_path = tmp_path / "foo" / "bar" / ".repo"
            repo_path.mkdir()

            # Pass the deep project subdirectory to find root upwards
            root = gemini_fix_clippy._find_android_root(project_path)

            # Should find the parent directory containing .repo
            self.assertEqual(root, tmp_path / "foo" / "bar")

    def test_find_android_root_failure(self):
        """Verify returns None if no .repo directory is found in parent tree."""
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp_path = pathlib.Path(tmp_dir).resolve()

            # Create directory structure: tmp_dir/foo/bar/baz (WITHOUT .repo)
            project_path = tmp_path / "foo" / "bar" / "baz"
            project_path.mkdir(parents=True)

            # Pass the deep project subdirectory
            root = gemini_fix_clippy._find_android_root(project_path)

            # Should not find any .repo, returning None
            self.assertIsNone(root)


if __name__ == "__main__":
    unittest.main()

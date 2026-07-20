// Copyright (C) 2025 The Android Open Source Project
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

// To run:
//
// ./android_cargo.py test -p crate_tool --test integration_test -- --nocapture

#[cfg(not(soong))]
mod test {
    use anyhow::Result;
    use crate_tool::{ManagedRepo, default_repo_root, maybe_build_cargo_embargo};
    use rooted_path::RootedPath;
    use std::{fs::remove_dir_all, path::Path, process::Command};
    use tempfile::TempDir;

    fn dump(path: impl AsRef<Path>) {
        Command::new("tree")
            .arg(path.as_ref().file_name().unwrap())
            .current_dir(path.as_ref().parent().unwrap())
            .spawn()
            .unwrap()
            .wait()
            .unwrap();
    }
    struct TempMonorepo {
        path: RootedPath,
        tempdir: TempDir,
    }

    impl TempMonorepo {
        fn new(path: RootedPath) -> Result<Self> {
            let tempdir = tempfile::tempdir_in(path.abs())?;
            Ok(TempMonorepo { path, tempdir })
        }
        fn path(&self) -> &RootedPath {
            &self.path
        }
        fn monorepo_path(&self) -> RootedPath {
            self.path
                .join(Path::new(self.tempdir.path().file_name().unwrap()))
                .unwrap()
                .join("test_monorepo")
                .unwrap()
        }
        fn vendored_path(&self) -> RootedPath {
            self.path
                .with_same_root("out/rust-vendored-crates")
                .unwrap()
                .join(self.monorepo_path().rel().parent().unwrap())
                .unwrap()
        }
    }

    impl Drop for TempMonorepo {
        fn drop(&mut self) {
            if self.vendored_path().abs().exists() {
                remove_dir_all(self.vendored_path().abs())
                    .expect("Failed to clean up vendored crates");
            }
        }
    }

    #[test]
    fn integration_test() -> Result<()> {
        let repo_root = default_repo_root()?;
        let managed_repo_path =
            TempMonorepo::new(RootedPath::new(repo_root, "development/tools")?)?;

        maybe_build_cargo_embargo(&managed_repo_path.path().root(), false)?;

        let managed_repo = ManagedRepo::new(managed_repo_path.monorepo_path(), false)?;
        managed_repo.init()?;

        // TEST: second init fails
        assert!(managed_repo.init().is_err(), "Second init should fail");

        // TEST: config panic
        std::fs::write(
            managed_repo_path.monorepo_path().abs().join("android_repo_config.toml"),
            "bad toml",
        )?;
        let repo_for_panic = ManagedRepo::new(managed_repo_path.monorepo_path(), false)?;
        assert!(
            std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let _ = repo_for_panic.analyze_import("base64");
            }))
            .is_err(),
            "Bad config should cause panic"
        );

        // Write custom config for denylist test
        std::fs::write(
            managed_repo_path.monorepo_path().abs().join("android_repo_config.toml"),
            r#"crate_denylist = ["denied_crate"]"#,
        )?;

        // TEST: analyze_import on denylisted crate
        managed_repo.analyze_import("denied_crate")?;

        // TEST: import on denylisted crate fails
        assert!(
            managed_repo.import("denied_crate", "1.0.0", false).is_err(),
            "Import of denylisted crate should fail"
        );

        assert!(
            managed_repo.analyze_import("nonexistent_crate_blah").is_err(),
            "Analyze import of non-existent crate"
        );

        // TEST: analyze_import with deps
        managed_repo.import("cfg-if", "1.0.0", false)?;
        managed_repo.analyze_import("log")?;

        // TEST: import with autoconfig=true
        managed_repo.import("once_cell", "1.18.0", true)?;

        // base64 has no deps
        managed_repo.analyze_import("base64")?;

        assert!(
            managed_repo.import("base64", "0.21.123", false).is_err(),
            "Import of non-existent version"
        );
        managed_repo.import("base64", "0.21.7", false)?;
        assert!(
            managed_repo.import("base64", "0.22.0", false).is_err(),
            "Import a crate that's already imported"
        );

        managed_repo.analyze_updates("base64")?;

        managed_repo.suggest_updates(
            true,
            crate_tool::SemverCompatibilityRule::Ignore,
            crate_tool::SemverCompatibilityRule::Ignore,
            false,
        )?;

        assert!(
            managed_repo.update("base64", "0.21.123", false).is_err(),
            "Update to non-existent version"
        );
        managed_repo.update("base64", "0.22.1", false)?;

        // TEST: update to older version fails
        assert!(
            managed_repo.update("base64", "0.21.7", false).is_err(),
            "Update to older version should fail"
        );

        // TEST: verify_checksums
        managed_repo.verify_checksums(["base64"].iter())?;

        // TEST: count_updates
        let monorepo_path = managed_repo_path.monorepo_path();
        let monorepo_dir = monorepo_path.abs();
        Command::new("git").arg("init").current_dir(monorepo_dir).output()?;
        Command::new("git")
            .args(["config", "user.name", "Test"])
            .current_dir(monorepo_dir)
            .output()?;
        Command::new("git")
            .args(["config", "user.email", "test@example.com"])
            .current_dir(monorepo_dir)
            .output()?;
        Command::new("git").args(["add", "."]).current_dir(monorepo_dir).output()?;
        Command::new("git")
            .args(["commit", "-m", "Initial commit"])
            .current_dir(monorepo_dir)
            .output()?;
        std::fs::write(monorepo_dir.join("dummy"), "dummy")?;
        Command::new("git").args(["add", "dummy"]).current_dir(monorepo_dir).output()?;
        Command::new("git")
            .args(["commit", "-m", "Update base64 to 0.22.1"])
            .current_dir(monorepo_dir)
            .output()?;

        managed_repo.count_updates()?;

        // TEST: analyze_import on already imported crate
        managed_repo.analyze_import("base64")?;

        // TEST: all_crate_names
        let names = managed_repo.all_crate_names()?;
        assert!(names.contains("base64"));

        // TEST: ManagedCrate::patches
        let base64_patches_dir = monorepo_dir.join("crates/base64/patches");
        std::fs::create_dir_all(&base64_patches_dir)?;
        std::fs::write(base64_patches_dir.join("dummy.patch"), "dummy")?;
        std::fs::write(base64_patches_dir.join("Android.bp.patch"), "dummy")?; // should be ignored
        let patches = managed_repo.managed_crate_for("base64")?.patches()?;
        assert_eq!(patches.len(), 1);

        // TEST: recontextualize_patches error (uncommitted changes)
        std::fs::write(monorepo_dir.join("crates/base64/dummy_uncommitted"), "uncommitted")?;
        assert!(
            managed_repo.recontextualize_patches(["base64"].iter()).is_err(),
            "recontextualize_patches should fail with uncommitted changes"
        );
        std::fs::remove_file(monorepo_dir.join("crates/base64/dummy_uncommitted"))?;

        // TEST: recontextualize_patches success
        std::fs::remove_file(base64_patches_dir.join("dummy.patch"))?;

        let readme_path = monorepo_dir.join("crates/base64/README.md");
        let original_readme = std::fs::read_to_string(&readme_path)?;
        let patched_readme = format!("{}\npatched\n", original_readme);
        std::fs::write(&readme_path, &patched_readme)?;

        Command::new("git")
            .args(["add", "crates/base64/README.md"])
            .current_dir(monorepo_dir)
            .output()?;
        let diff_output = Command::new("git")
            .args(["diff", "--cached", "--relative=crates/base64"])
            .current_dir(monorepo_dir)
            .output()?;
        let patch_content = String::from_utf8(diff_output.stdout)?;

        let patch_file_path = base64_patches_dir.join("custom.patch");
        std::fs::write(&patch_file_path, patch_content)?;

        Command::new("git").args(["add", "."]).current_dir(monorepo_dir).output()?;
        Command::new("git")
            .args(["commit", "-m", "Apply custom patch"])
            .current_dir(monorepo_dir)
            .output()?;

        managed_repo.recontextualize_patches(["base64"].iter())?;

        // TEST: analyze_updates on patched crate
        managed_repo.analyze_updates("base64")?;

        // TEST: suggest_updates skipping patched crate
        managed_repo.suggest_updates(
            false, // consider_patched_crates = false
            crate_tool::SemverCompatibilityRule::Ignore,
            crate_tool::SemverCompatibilityRule::Ignore,
            false, // json = false
        )?;

        // TEST: analyze_updates on crate with deps
        managed_repo.import("log", "0.4.18", false)?;
        managed_repo.analyze_updates("log")?;

        // TEST: update error with invalid update_with
        std::fs::write(
            monorepo_dir.join("crates/log/android_config.toml"),
            r#"update_with = ["nonexistent_dep"]"#,
        )?;
        assert!(
            managed_repo.update("log", "0.4.20", false).is_err(),
            "Update should fail if update_with dependency not found"
        );

        // TEST: updatable_crates
        managed_repo.updatable_crates()?;

        // TEST: suggest_updates with json
        managed_repo.suggest_updates(
            true,
            crate_tool::SemverCompatibilityRule::Ignore,
            crate_tool::SemverCompatibilityRule::Ignore,
            true, // json = true
        )?;

        // TEST: offline repo
        let _offline_repo = ManagedRepo::new(managed_repo_path.monorepo_path(), true)?;

        // TEST: regenerate with patches dir (covers copying dir customizations AND updates checksums for preupload_check)
        managed_repo.regenerate(["base64"].iter(), true, false)?;

        // TEST: preupload_check with changed files
        std::env::set_var("REPO_PATH", "development/tools");
        let rel_monorepo = monorepo_path.rel();
        let prefix = rel_monorepo.strip_prefix("development/tools").unwrap();
        let file_to_check = prefix.join("crates/base64/src/lib.rs");
        managed_repo.preupload_check(&[file_to_check.to_string_lossy().to_string()])?;

        // TEST: preupload_check with duplicate in crate-list.txt
        let crate_list_path = monorepo_dir.join("pseudo_crate/crate-list.txt");
        let old_crate_list = std::fs::read_to_string(&crate_list_path)?;
        std::fs::write(&crate_list_path, format!("base64\nbase64\n{}", old_crate_list))?;
        assert!(managed_repo.preupload_check(&[]).is_err());
        std::fs::write(&crate_list_path, old_crate_list)?;

        #[cfg(not(target_os = "macos"))]
        dump(managed_repo_path.monorepo_path());

        Ok(())
    }
}

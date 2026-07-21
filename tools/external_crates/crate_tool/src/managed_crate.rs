// Copyright (C) 2024 The Android Open Source Project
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

use std::{
    cell::OnceCell,
    collections::BTreeSet,
    fs::{copy, read, read_dir, read_to_string, remove_dir_all, remove_file, rename, write},
    io::ErrorKind,
    os::unix::fs::symlink,
    path::{Path, PathBuf},
    process::Command,
};

use anyhow::{Context, Result, anyhow, bail};
use crate_config::CrateConfig;
use glob::glob;
use google_metadata::GoogleMetadata;
use itertools::Itertools;
use license_checker::{LicenseState, find_licenses};
use name_and_version::NamedAndVersioned;
use rooted_path::RootedPath;
use semver::Version;
use success_or_error::SuccessOrError;
use test_mapping::TestMapping;

use crate::{
    android_bp::run_cargo_embargo,
    copy_dir,
    crate_type::Crate,
    ensure_exists_and_empty,
    patch::Patch,
    pseudo_crate::{CargoVendorClean, PseudoCrate},
};

#[derive(Debug)]
pub struct ManagedCrate<State: ManagedCrateState> {
    /// The crate with Android customizations, a subdirectory of crates/.
    android_crate: Crate,
    config: OnceCell<CrateConfig>,
    extra: State,
}

#[derive(Debug)]
pub struct New {}

/// Crate state indicating we have run `cargo vendor` on the pseudo-crate.
#[derive(Debug)]
pub struct Vendored {
    /// The vendored copy of the crate, from running `cargo vendor`
    vendored_crate: Crate,
}

/// Crate state indicating we have copied the vendored code to a temporary build
/// directory, copied over Android customizations, and applied patches.
#[derive(Debug)]
pub struct CopiedAndPatched {
    /// The vendored copy of the crate, from running `cargo vendor`
    vendored_crate: Crate,
    /// The license terms and associated license files.
    licenses: LicenseState,
}
pub trait ManagedCrateState {}
impl ManagedCrateState for New {}
impl ManagedCrateState for Vendored {}
impl ManagedCrateState for CopiedAndPatched {}

static CUSTOMIZATIONS: &[&str] = &[
    "*.bp",
    "*.bp.fragment",
    "*.mk",
    "android_config.toml",
    "android",
    "cargo_embargo.json",
    "patches",
    "METADATA",
    "TEST_MAPPING",
];

impl<State: ManagedCrateState> ManagedCrate<State> {
    pub fn name(&self) -> &str {
        self.android_crate.name()
    }
    pub fn android_version(&self) -> &Version {
        self.android_crate.version()
    }
    pub fn android_crate_path(&self) -> &RootedPath {
        self.android_crate.path()
    }
    pub fn config(&self) -> &CrateConfig {
        self.config.get_or_init(|| {
            CrateConfig::read(self.android_crate_path().abs()).unwrap_or_else(|e| {
                panic!(
                    "Failed to read crate config {}/{}: {}",
                    self.android_crate_path(),
                    crate_config::CONFIG_FILE_NAME,
                    e
                )
            })
        })
    }
    fn patch_dir(&self) -> RootedPath {
        self.android_crate_path().join("patches").unwrap()
    }
    fn temporary_build_directory(&self) -> RootedPath {
        self.android_crate
            .path()
            .with_same_root("out/rust-crate-temporary-build")
            .unwrap()
            .join(self.name())
            .unwrap()
    }
    pub fn patches(&self) -> Result<Vec<PathBuf>> {
        let mut patches = Vec::new();
        let patch_dir = self.patch_dir();
        if patch_dir.abs().exists() {
            for entry in read_dir(&patch_dir).context(format!("Failed to read_dir {patch_dir}"))? {
                let entry = entry?;
                if entry.file_name() == "Android.bp.patch"
                    || entry.file_name() == "Android.bp.diff"
                    || entry.file_name() == "rules.mk.diff"
                    || entry.file_name() == "rules.mk.patch"
                {
                    continue;
                }
                patches.push(entry.path());
            }
        }
        patches.sort();

        Ok(patches)
    }
    pub fn recontextualize_patches(&self) -> Result<()> {
        let output = Command::new("git")
            .args(["status", "--porcelain", "."])
            .current_dir(self.android_crate_path())
            .output()?
            .success_or_error()?;
        if !output.stdout.is_empty() {
            return Err(anyhow!(
                "Crate directory {} has uncommitted changes",
                self.android_crate_path()
            ));
        }
        let mut new_patch_contents = Vec::new();
        for patch in self.patches()? {
            println!("Recontextualizing {}", patch.display());
            // Patch files can be in many different formats, and patch is very
            // forgiving. We might be able to use "git apply -R --directory=crates/foo"
            // once we have everything in the same format.
            Command::new("patch")
                .args(["-R", "-p1", "-l", "--reject-file=-", "--no-backup-if-mismatch", "-i"])
                .arg(&patch)
                .current_dir(self.android_crate_path())
                .spawn()?
                .wait()?
                .success_or_error()?;
            Command::new("git")
                .args(["add", "."])
                .current_dir(self.android_crate_path())
                .spawn()?
                .wait()?
                .success_or_error()?;
            let output = Command::new("git")
                .args([
                    "diff",
                    format!("--relative=crates/{}", self.name()).as_str(),
                    "-p",
                    "--stat",
                    "-R",
                    "--staged",
                    ".",
                ])
                .current_dir(self.android_crate_path())
                .output()?
                .success_or_error()?;
            Command::new("git")
                .args(["restore", "--staged", "."])
                .current_dir(self.android_crate_path())
                .spawn()?
                .wait()?
                .success_or_error()?;
            Command::new("git")
                .args(["restore", "."])
                .current_dir(self.android_crate_path())
                .spawn()?
                .wait()?
                .success_or_error()?;
            Command::new("git")
                .args(["clean", "-f", "."])
                .current_dir(self.android_crate_path())
                .spawn()?
                .wait()?
                .success_or_error()?;
            let patch_contents = read_to_string(&patch)?;
            let parsed = Patch::parse(&patch_contents);
            new_patch_contents.push((patch, parsed.reassemble(&output.stdout)));
        }
        for (path, contents) in new_patch_contents {
            write(path, contents)?;
        }
        Ok(())
    }
}

impl ManagedCrate<New> {
    pub fn new(android_crate: Crate) -> Self {
        ManagedCrate { android_crate, config: OnceCell::new(), extra: New {} }
    }
    fn into_vendored(
        self,
        pseudo_crate: &PseudoCrate<CargoVendorClean>,
    ) -> Result<ManagedCrate<Vendored>> {
        let vendored_crate =
            Crate::from(pseudo_crate.vendored_dir_for(self.android_crate.name())?.clone())?;
        Ok(ManagedCrate {
            android_crate: self.android_crate,
            config: self.config,
            extra: Vendored { vendored_crate },
        })
    }

    pub fn regenerate(
        self,
        pseudo_crate: &PseudoCrate<CargoVendorClean>,
        run_cargo_embargo: bool,
        update_imports: bool,
        verbose: bool,
    ) -> Result<ManagedCrate<CopiedAndPatched>> {
        let regenerated = self.into_vendored(pseudo_crate)?.regenerate(
            run_cargo_embargo,
            update_imports,
            verbose,
        )?;
        Ok(regenerated)
    }
}

impl ManagedCrate<Vendored> {
    fn into_copied_and_patched(
        self,
        licenses: LicenseState,
    ) -> Result<ManagedCrate<CopiedAndPatched>> {
        Ok(ManagedCrate {
            android_crate: self.android_crate,
            config: self.config,
            extra: CopiedAndPatched { vendored_crate: self.extra.vendored_crate, licenses },
        })
    }
    /// Makes a clean copy of the vendored crates in a temporary build directory.
    fn copy_to_temporary_build_directory(&self) -> Result<()> {
        let build_dir = self.temporary_build_directory();
        ensure_exists_and_empty(&build_dir)?;
        remove_dir_all(&build_dir).context(format!("Failed to remove {build_dir}"))?;
        copy_dir(self.extra.vendored_crate.path(), &build_dir).context(format!(
            "Failed to copy {} to {}",
            self.extra.vendored_crate.path(),
            self.temporary_build_directory()
        ))?;
        Ok(())
    }
    /// Copies Android-specific customizations, such as Android.bp, METADATA, etc. from
    /// the managed crate directory to the temporary build directory. These are things that
    /// we have added and know need to be preserved.
    fn copy_customizations(&self) -> Result<()> {
        let dest_dir = self.temporary_build_directory();
        for pattern in CUSTOMIZATIONS {
            let full_pattern = self.android_crate.path().join(pattern)?;
            for entry in glob(
                full_pattern
                    .abs()
                    .to_str()
                    .ok_or(anyhow!("Failed to convert path {} to str", full_pattern))?,
            )? {
                let entry = entry?;
                let filename = entry
                    .file_name()
                    .context(format!("Failed to get file name for {}", entry.display()))?
                    .to_os_string();
                if entry.is_dir() {
                    copy_dir(&entry, &dest_dir.join(filename)?).context(format!(
                        "Failed to copy {} to {}",
                        entry.display(),
                        dest_dir
                    ))?;
                } else {
                    let dest_file = dest_dir.join(&filename)?;
                    if dest_file.abs().exists() {
                        return Err(anyhow!("Destination file {} exists", dest_file));
                    }
                    copy(&entry, dest_dir.join(filename)?).context(format!(
                        "Failed to copy {} to {}",
                        entry.display(),
                        dest_dir
                    ))?;
                }
            }
        }
        Ok(())
    }
    /// Applies patches from the patches/ directory in a deterministic order.
    ///
    /// Patches to the Android.bp and rules.mk file are excluded as they are applied
    /// later, by cargo_embargo
    fn apply_patches(&self) -> Result<()> {
        for patch in self.patches()? {
            let patchname = self.android_crate.name().to_owned()
                + "/patches/"
                + &patch.file_name().unwrap_or_default().to_string_lossy();

            let patch_with_extra_args = |args: &[&str]| {
                let mut cmd = Command::new("patch");
                cmd.args(args)
                    .args(["-p1", "-l", "--no-backup-if-mismatch", "-i"])
                    .arg(&patch)
                    .current_dir(self.temporary_build_directory());
                cmd
            };

            // Run the patch command first with `--dry-run`. If this fails, we'll error out with the
            // tree in a clean state, rather than in a state that potentially has a
            // partially-applied patch.
            let output_or_error =
                patch_with_extra_args(&["--dry-run"]).output()?.success_or_error();
            if let Err(success_or_error::Error::CommandFailedwithOutput { ref stdout, .. }) =
                output_or_error
            {
                if stdout.contains("Reversed (or previously applied) patch detected!") {
                    println!(
                        "\nTIP: This patch may have landed upstream. Check that it has. If so, try removing {:?} and run the crate_tool again.\n",
                        patchname
                    );
                }
            }
            output_or_error.with_context(|| {
                format!("Failed to apply patch file {} with `--dry-run`", patchname)
            })?;

            patch_with_extra_args(&[]).output()?.success_or_error().with_context(|| {
                format!("Failed to apply patch file {}, but --dry-run passed", patchname)
            })?;
        }
        Ok(())
    }

    pub fn regenerate(
        self,
        run_cargo_embargo: bool,
        update_imports: bool,
        verbose: bool,
    ) -> Result<ManagedCrate<CopiedAndPatched>> {
        self.copy_to_temporary_build_directory()?;
        self.copy_customizations()?;

        // Delete stuff that we don't want to keep around, as specified in the
        // android_config.toml
        for deletion in self.config().deletions() {
            let dir = self.temporary_build_directory().join(deletion)?;
            if dir.abs().is_dir() {
                remove_dir_all(&dir).context(format!("Failed to remove {dir}"))?;
            } else {
                remove_file(&dir).context(format!("Failed to remove {dir}"))?;
            }
        }

        self.apply_patches()?;

        let licenses = find_licenses(
            self.temporary_build_directory(),
            self.name(),
            Crate::from(self.temporary_build_directory())?.license(),
        )?;
        let regenerated = self.into_copied_and_patched(licenses)?;
        regenerated.regenerate(run_cargo_embargo, update_imports, verbose)?;
        Ok(regenerated)
    }
}

fn file_contents_identical(a: &Path, b: &Path) -> Result<bool> {
    let a_len =
        a.metadata().with_context(|| format!("reading metadata for {}", a.display()))?.len();

    let b_len =
        b.metadata().with_context(|| format!("reading metadata for {}", b.display()))?.len();

    if a_len != b_len {
        return Ok(false);
    }

    let a_contents = read(a).with_context(|| format!("reading contents for {}", a.display()))?;

    let b_contents = read(b).with_context(|| format!("reading contents for {}", b.display()))?;
    Ok(a_contents == b_contents)
}

impl ManagedCrate<CopiedAndPatched> {
    pub fn regenerate(
        &self,
        run_cargo_embargo: bool,
        update_imports: bool,
        verbose: bool,
    ) -> Result<()> {
        // License logic must happen AFTER applying patches, because we use patches
        // to add missing license files. It must also happen BEFORE cargo_embargo,
        // because cargo_embargo needs to put license information in the Android.bp.
        self.update_license_files()?;

        // If the crate has an out/ directory, that means we cannot skip running cargo_embargo.
        // The out/ directory is used by cargo_embargo to preserve files generated
        // by a build script. Soong can't run build scripts, so we rely on cargo_embargo
        // to run `cargo build` and save the intermediates.
        if run_cargo_embargo || self.android_crate_path().abs().join("out").exists() {
            self.run_cargo_embargo(verbose)?;
        }

        self.update_metadata()?;
        self.fix_test_mapping(update_imports)?;
        // Fails on dangling symlinks, which happens when we run on the log crate.
        checksum::generate(self.temporary_build_directory())?;

        let android_crate_dir = self.android_crate.path();
        remove_dir_all(android_crate_dir)?;
        move_dir(self.temporary_build_directory(), android_crate_dir)?;
        Ok(())
    }
    fn update_license_files(&self) -> Result<()> {
        // For every chosen license, we must be able to find an associated
        // license file.
        if !self.extra.licenses.unsatisfied.is_empty() {
            bail!(
                "Could not find license files for some licenses: {:?}",
                self.extra.licenses.unsatisfied
            );
        }

        // SOME license must apply to the code. If none apply, that's an error.
        if self.extra.licenses.satisfied.is_empty() {
            bail!("No license terms were found for this crate");
        }

        // There should be no license files for terms not mentioned in Cargo.toml
        // license expression. For example, if Cargo.toml says "Apache-2.0" and we
        // find a file named "LICENSE-MIT", that suggests that something suspicious might
        // be going on.
        if !self.extra.licenses.unexpected.is_empty() {
            bail!(
                "Found unexpected license files that don't correspond to any terms of {}: {:?}",
                self.android_crate.license().unwrap_or("<license terms not found in Cargo.toml>"),
                self.extra.licenses.unexpected
            );
        }

        let temporary_build_dir: PathBuf = self.temporary_build_directory().abs().into();
        // Per go/thirdparty/licenses#multiple:
        // "Delete any LICENSE files or license texts that were not selected and are not in use."
        for unneeded_license_file in self.extra.licenses.unneeded.values() {
            remove_file(temporary_build_dir.join(unneeded_license_file))?;
        }

        // Per http://go/thirdpartyreviewers#license:
        // "There must be a file called LICENSE containing an allowed third party license."

        let license_files = self
            .extra
            .licenses
            .satisfied
            .values()
            .map(|path| path.as_path())
            .collect::<BTreeSet<_>>();
        let canonical_license_file_name = Path::new("LICENSE");
        let canonical_license_path = temporary_build_dir.join("LICENSE");
        if license_files.len() == 1 {
            // If there's a single applicable license file, it must either
            // be called LICENSE, or else we need to symlink LICENSE to it.
            let license_file = license_files.first().unwrap();
            if *license_file != canonical_license_file_name {
                if canonical_license_path.exists() {
                    let license_path = temporary_build_dir.join(license_file);
                    if !file_contents_identical(&canonical_license_path, &license_path)
                        .with_context(|| {
                            format!(
                                "comparing {} with {}",
                                canonical_license_path.display(),
                                license_file.display()
                            )
                        })?
                    {
                        // TODO: Maybe just blindly delete LICENSE and replace it with a symlink.
                        // Currently, we have to use a deletions config in android_config.toml
                        // to remove it.
                        bail!(
                            "Found a single license file {}, but we can't create a symlink to it because a file named LICENSE already exists",
                            license_file.display()
                        );
                    }
                    remove_file(&canonical_license_path)
                        .context("removing existing LICENSE file")?;
                }
                symlink(license_file, canonical_license_path)?;
            }
        } else {
            // We found multiple license files. Per go/thirdparty/licenses#multiple they should
            // be concatenated into a single LICENSE file, separated by dashed line dividers.
            let mut license_contents = Vec::new();
            for file in license_files {
                license_contents
                    .push(read_to_string(self.temporary_build_directory().abs().join(file))?);
            }
            // TODO: Maybe warn if LICENSE file exists. But there are cases where we can't just delete it
            // because it contains *some* of the necessary license texts.
            write(
                canonical_license_path,
                license_contents.iter().join("\n\n------------------\n\n"),
            )?;
        }

        self.extra.licenses.update_module_license_files(&self.temporary_build_directory())?;
        Ok(())
    }

    /// Runs cargo_embargo on the crate in the temporary build directory.
    ///
    /// Because cargo_embargo can modify Cargo.lock files, we save them, if present.
    fn run_cargo_embargo(&self, verbose: bool) -> Result<()> {
        let temporary_build_path = self.temporary_build_directory();

        let cargo_lock = temporary_build_path.join("Cargo.lock")?;
        let saved_cargo_lock = temporary_build_path.join("Cargo.lock.saved")?;
        if cargo_lock.abs().exists() {
            rename(&cargo_lock, &saved_cargo_lock)?;
        }

        run_cargo_embargo(&temporary_build_path, verbose)?
            .success_or_error()
            .context(format!("cargo_embargo execution failed for {}", self.name()))?;

        if cargo_lock.abs().exists() {
            remove_file(&cargo_lock)?;
        }
        if saved_cargo_lock.abs().exists() {
            rename(saved_cargo_lock, cargo_lock)?;
        }

        Ok(())
    }
    /// Updates the METADATA file in the temporary build directory.
    fn update_metadata(&self) -> Result<()> {
        let mut metadata =
            GoogleMetadata::try_from(self.temporary_build_directory().join("METADATA").unwrap())?;
        metadata.update(
            self.name(),
            self.extra.vendored_crate.version().to_string(),
            self.extra.vendored_crate.description(),
            self.extra.licenses.most_restrictive_type(),
        );
        metadata.write()?;

        Ok(())
    }
    /// Updates the TEST_MAPPING file in the temporary build directory, by
    /// removing deleted tests and adding new tests as post-submits.
    fn fix_test_mapping(&self, update_imports: bool) -> Result<()> {
        let mut tm = TestMapping::read(self.temporary_build_directory())?;
        let mut changed = tm.fix_import_paths();
        changed |= tm.add_new_tests_to_postsubmit()?;
        changed |= tm.remove_unknown_tests()?;
        if update_imports {
            tm.update_imports()?;
            changed = true;
        }
        if changed {
            println!("Updating TEST_MAPPING for {}", self.name());
            tm.write()?;
        }
        Ok(())
    }
}

/// Moves a directory from `from` to `to`.
///
/// Unlike `std::fs::rename`, this works across devices.
///
/// If the rename crosses devices, this will copy the file from `from` to `to`
/// and then remove the file at `from`.
fn move_dir<P: AsRef<Path>, Q: AsRef<Path>>(from: P, to: Q) -> Result<()> {
    match rename(&from, &to) {
        Err(e) if e.kind() == ErrorKind::CrossesDevices => {
            copy_dir(&from, to)?;
            remove_dir_all(from)
        }
        res => res,
    }?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, write};
    use tempfile::tempdir;

    #[test]
    fn test_file_contents_identical() -> Result<()> {
        let dir = tempdir()?;
        let file1 = dir.path().join("file1");
        let file2 = dir.path().join("file2");
        let file3 = dir.path().join("file3");
        let file4 = dir.path().join("file4");

        write(&file1, "hello")?;
        write(&file2, "hello")?;
        write(&file3, "world")?;
        write(&file4, "long content")?;

        assert!(file_contents_identical(&file1, &file2)?);
        assert!(!file_contents_identical(&file1, &file3)?);
        assert!(!file_contents_identical(&file1, &file4)?);
        Ok(())
    }

    #[test]
    fn test_move_dir() -> Result<()> {
        let dir = tempdir()?;
        let src = dir.path().join("src");
        let dst = dir.path().join("dst");

        create_dir(&src)?;
        write(src.join("file"), "hello")?;

        move_dir(&src, &dst)?;

        assert!(!src.exists());
        assert!(dst.exists());
        assert!(dst.join("file").exists());
        assert_eq!(std::fs::read_to_string(dst.join("file"))?, "hello");

        Ok(())
    }
}

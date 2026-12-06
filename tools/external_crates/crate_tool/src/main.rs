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

//! A command-line tool for managing repositories of 3rd party crates
//! such as external/rust/android-crates-io.

use std::{collections::BTreeSet, path::PathBuf};

use anyhow::{Result, bail};
use clap::{Args, Parser, Subcommand};
use crate_tool::{
    ManagedRepo, SemverCompatibilityRule, default_repo_root, maybe_build_cargo_embargo,
};
use rooted_path::RootedPath;

#[derive(Parser)]
struct Cli {
    #[command(subcommand)]
    command: Cmd,

    // The path to the Android source repo.
    #[arg(long, default_value_os_t=default_repo_root().unwrap_or(PathBuf::from(".")))]
    android_root: PathBuf,

    // The path to the crate monorepo, relative to the Android source repo.
    #[arg(long, default_value_os_t=PathBuf::from("external/rust/android-crates-io"))]
    managed_repo_path: PathBuf,

    /// Rebuild cargo_embargo and bpfmt, even if they are already present in the out directory.
    #[arg(long, default_value_t = false)]
    rebuild_cargo_embargo: bool,

    /// Print command output in case of error, and full diffs.
    #[arg(long, default_value_t = false)]
    verbose: bool,

    /// Don't make network requests to crates.io. Only check the local cache.
    #[arg(long, default_value_t = false)]
    offline: bool,
}

#[derive(Subcommand)]
enum Cmd {
    /// Analyze a crate to see if it can be imported.
    #[command(hide = true)]
    AnalyzeImport {
        /// The crate name.
        crate_name: String,
    },
    /// Import a crate and its dependencies into the monorepo.
    #[command(hide = true)]
    Import {
        /// The crate name.
        crate_name: String,

        /// The crate version.
        version: String,

        /// Run "cargo_embargo autoconfig"
        #[arg(long, default_value_t = false)]
        autoconfig: bool,
    },
    /// Regenerate crates from vendored code by applying patches, running cargo_embargo, etc.
    Regenerate {
        /// Skip running cargo_embargo and just regenerate license files and other metadata.
        #[arg(long, default_value_t = false)]
        metadata_only: bool,

        /// If true, update the imports section of TEST_MAPPING. This is slow because it requires
        /// searching Android.bp files for targets that depend on this crate.
        #[arg(long, default_value_t = false)]
        update_imports: bool,

        #[command(flatten)]
        crates: CrateList,
    },
    /// Run pre-upload checks.
    PreuploadCheck {
        /// List of changed files
        files: Vec<String>,
    },
    /// Recontextualize patch files.
    RecontextualizePatches {
        #[command(flatten)]
        crates: CrateList,
    },
    /// Find crates with a newer version on crates.io
    UpdatableCrates {},
    /// Analyze possible updates for a crate and try to identify potential problems.
    AnalyzeUpdates { crate_name: String },
    /// Suggest crate updates.
    SuggestUpdates {
        /// Don't exclude crates that have patches.
        #[arg(long, default_value_t = false)]
        patches: bool,

        /// How strict to be about enforcing semver compatibility.
        #[arg(long, value_enum, default_value_t = SemverCompatibilityRule::Loose)]
        semver_compatibility: SemverCompatibilityRule,

        /// How strict to be about enforcing semver compatibility for dependencies.
        #[arg(long, value_enum, default_value_t = SemverCompatibilityRule::Ignore)]
        dep_semver_compatibility: SemverCompatibilityRule,

        #[arg(long, default_value_t = false)]
        json: bool,
    },
    /// Update a crate to the specified version.
    Update {
        /// The crate name.
        crate_name: String,

        /// The crate version.
        version: String,

        #[arg(long, default_value_t = false)]
        allow_older: bool,
    },
    /// Initialize a new managed repo.
    Init {},
    /// Verify checksums for a crate.
    VerifyChecksum {
        #[command(flatten)]
        crates: CrateList,
    },
    /// Count the number of update-based commits submitted
    CountUpdates {},
}

#[derive(Args)]
struct CrateList {
    /// The crate names.
    crates: Vec<String>,

    /// All crates.
    #[arg(long, default_value_t = false)]
    all: bool,

    /// Comma-separated list of crates to exclude from --all.
    #[arg(long, value_parser = CrateList::parse_crate_list, required=false, default_value="")]
    exclude: BTreeSet<String>,
}

impl CrateList {
    fn to_list(&self, managed_repo: &ManagedRepo) -> Result<Vec<String>> {
        Ok(if self.all {
            managed_repo.all_crate_names()?.difference(&self.exclude).cloned().collect::<Vec<_>>()
        } else {
            if self.crates.is_empty() {
                bail!("No crates specified");
            }
            self.crates.clone()
        })
    }
    pub fn parse_crate_list(arg: &str) -> Result<BTreeSet<String>> {
        Ok(arg.split(',').map(|k| k.to_string()).collect())
    }
}

fn main() -> Result<()> {
    env_logger::init();

    let args = Cli::parse();

    maybe_build_cargo_embargo(&args.android_root, args.rebuild_cargo_embargo)?;

    let managed_repo = ManagedRepo::new(
        RootedPath::new(args.android_root, args.managed_repo_path)?,
        args.offline
            || matches!(args.command, Cmd::SuggestUpdates { .. } | Cmd::UpdatableCrates { .. }),
    )?;

    match args.command {
        Cmd::Regenerate { crates, metadata_only, update_imports } => {
            let run_cargo_embargo = !metadata_only;
            managed_repo.regenerate(
                crates.to_list(&managed_repo)?.into_iter(),
                run_cargo_embargo,
                update_imports,
                args.verbose,
            )
        }
        Cmd::PreuploadCheck { files } => managed_repo.preupload_check(&files),
        Cmd::AnalyzeImport { crate_name } => managed_repo.analyze_import(&crate_name),
        Cmd::Import { crate_name, version, autoconfig } => {
            managed_repo.import(&crate_name, &version, autoconfig, args.verbose)
        }
        Cmd::RecontextualizePatches { crates } => {
            managed_repo.recontextualize_patches(crates.to_list(&managed_repo)?.into_iter())
        }
        Cmd::UpdatableCrates {} => managed_repo.updatable_crates(),
        Cmd::AnalyzeUpdates { crate_name } => managed_repo.analyze_updates(crate_name),
        Cmd::SuggestUpdates { patches, semver_compatibility, dep_semver_compatibility, json } => {
            managed_repo.suggest_updates(
                patches,
                semver_compatibility,
                dep_semver_compatibility,
                json,
            )
        }
        Cmd::Update { crate_name, version, allow_older } => {
            managed_repo.update(crate_name, version, allow_older, args.verbose)
        }
        Cmd::Init {} => managed_repo.init(),
        Cmd::VerifyChecksum { crates } => {
            managed_repo.verify_checksums(crates.to_list(&managed_repo)?.into_iter())
        }
        Cmd::CountUpdates {} => managed_repo.count_updates(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_crate_list() {
        let list = CrateList::parse_crate_list("foo,bar").unwrap();
        assert_eq!(list.len(), 2);
        assert!(list.contains("foo"));
        assert!(list.contains("bar"));
    }

    #[test]
    fn test_to_list() {
        let dir = tempfile::tempdir().unwrap();
        let repo_dir = dir.path().join("repo");
        let repo = ManagedRepo::new(RootedPath::new(dir.path(), "repo").unwrap(), true).unwrap();
        repo.init().unwrap();
        std::fs::create_dir_all(repo_dir.join("crates/foo")).unwrap();

        let list = CrateList { crates: vec![], all: true, exclude: BTreeSet::new() };
        assert_eq!(list.to_list(&repo).unwrap(), vec!["foo"]);

        let list =
            CrateList { crates: vec!["bar".to_string()], all: false, exclude: BTreeSet::new() };
        assert_eq!(list.to_list(&repo).unwrap(), vec!["bar"]);

        let list = CrateList { crates: vec![], all: false, exclude: BTreeSet::new() };
        assert!(list.to_list(&repo).is_err());
    }
}

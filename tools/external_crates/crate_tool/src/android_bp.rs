// Copyright (C) 2023 The Android Open Source Project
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
    env,
    ffi::OsString,
    path::{Path, PathBuf},
    process::{Command, Output, Stdio},
    time::{Duration, SystemTime},
};

use anyhow::{Context, Result};
use rooted_path::RootedPath;
use success_or_error::SuccessOrError;

fn arch_dir() -> &'static str {
    if std::env::consts::OS == "macos" { "darwin-x86" } else { "linux-x86" }
}

fn cargo_embargo_rel_path() -> PathBuf {
    Path::new("out/host").join(arch_dir()).join("bin/cargo_embargo")
}

fn add_bpfmt_to_path(repo_root: impl AsRef<Path>) -> Result<OsString> {
    let host_bin = repo_root.as_ref().join("prebuilts/build-tools").join(arch_dir()).join("bin");
    let new_path = match env::var_os("PATH") {
        Some(p) => {
            let mut paths = vec![host_bin];
            paths.extend(env::split_paths(&p));
            env::join_paths(paths)?
        }
        None => host_bin.as_os_str().into(),
    };
    Ok(new_path)
}

pub fn run_cargo_embargo(temporary_build_path: &RootedPath, verbose: bool) -> Result<Output> {
    maybe_build_cargo_embargo(&temporary_build_path.root(), false)?;
    let new_path = add_bpfmt_to_path(temporary_build_path.root())?;

    let mut cmd =
        Command::new(temporary_build_path.with_same_root(cargo_embargo_rel_path())?.abs());
    if verbose {
        cmd.stdout(Stdio::inherit());
        cmd.stderr(Stdio::inherit());
    }
    let output = cmd
        .args(["generate", "cargo_embargo.json"])
        .env("PATH", new_path)
        .env("ANDROID_BUILD_TOP", temporary_build_path.root())
        .env_remove("OUT_DIR")
        .current_dir(temporary_build_path)
        .output()
        .context(format!("Failed to execute {:?}", cmd.get_program()))?;

    Ok(output)
}

pub fn cargo_embargo_autoconfig(path: &RootedPath, verbose: bool) -> Result<Output> {
    maybe_build_cargo_embargo(&path.root(), false)?;
    let new_path = add_bpfmt_to_path(path.root())?;

    let mut cmd = Command::new(path.with_same_root(cargo_embargo_rel_path())?.abs());
    if verbose {
        cmd.stdout(Stdio::inherit());
        cmd.stderr(Stdio::inherit());
    }
    cmd.args(["autoconfig", "cargo_embargo.json"])
        .env("PATH", new_path)
        .env("ANDROID_BUILD_TOP", path.root())
        .env_remove("OUT_DIR")
        .current_dir(path)
        .output()
        .context(format!("Failed to execute {:?}", cmd.get_program()))
}

/// Rebuilds cargo_embargo if it hasn't been built recently, or `force_rebuild` is true.
pub fn maybe_build_cargo_embargo(repo_root: &impl AsRef<Path>, force_rebuild: bool) -> Result<()> {
    let cargo_embargo = repo_root.as_ref().join(cargo_embargo_rel_path());
    if force_rebuild
        || !cargo_embargo.exists()
        || SystemTime::now().duration_since(cargo_embargo.metadata()?.modified()?)?
            > Duration::from_secs(14 * 24 * 60 * 60)
    {
        println!("Rebuilding cargo_embargo");
        return build_cargo_embargo(repo_root);
    }
    Ok(())
}

fn build_cargo_embargo(repo_root: &impl AsRef<Path>) -> Result<()> {
    let (cmd, args) = match env::var_os("ANDROID_BUILD_TOP") {
        Some(_) => ("m", ["cargo_embargo"].as_slice()),
        None => ("bash", ["-c", "source build/envsetup.sh && lunch aosp_cf_x86_64_phone-trunk_staging-eng && m cargo_embargo"].as_slice()),
    };
    Command::new(cmd)
        .args(args)
        .env_remove("OUT_DIR")
        .current_dir(repo_root)
        .spawn()
        .context("Failed to spawn build of cargo embargo")?
        .wait()
        .context("Failed to wait on child process building cargo embargo")?
        .success_or_error()
        .context("Failed to build_cargo_embargo")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_add_bpfmt_to_path() {
        let original_path = std::env::var_os("PATH");

        std::env::set_var("PATH", "/dummy");
        let path = add_bpfmt_to_path(".").unwrap();
        assert!(path.to_string_lossy().contains("/dummy"));

        std::env::remove_var("PATH");
        let path = add_bpfmt_to_path(".").unwrap();
        assert!(!path.to_string_lossy().contains("/dummy"));

        if let Some(p) = original_path {
            std::env::set_var("PATH", p);
        }
    }
}

use std::{
    env, fs, io,
    path::{Path, PathBuf},
    process::Command,
};

use anyhow::{Context, Result, ensure};
use flate2::{Compression, write::GzEncoder};
use serde_json::Value;
use tempfile::NamedTempFile;

const HELPER: &str = "rimr-steam-native";

pub(crate) fn stage(
    workspace: &Path,
    target: &str,
    output: &Path,
    release: bool,
    sign: bool,
) -> Result<()> {
    let binary = build(workspace, target, release)?;
    let parent = output
        .parent()
        .context("the Steam helper output requires a parent directory")?;
    fs::create_dir_all(parent)?;
    let mut staged = NamedTempFile::new_in(parent)?;
    if target.contains("-linux-") {
        // linuxdeploy discovers ELF imports in the AppDir. Keep the helper compressed so it
        // cannot attempt to resolve or bundle the proprietary Steam library during packaging.
        let mut encoder = GzEncoder::new(staged.as_file_mut(), Compression::default());
        io::copy(&mut fs::File::open(binary)?, &mut encoder)?;
        encoder.finish()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;

            fs::set_permissions(staged.path(), fs::Permissions::from_mode(0o644))?;
        }
    } else {
        fs::copy(binary, staged.path())?;
    }

    if sign {
        sign_macos_helper(workspace, staged.path())?;
    }
    staged
        .persist(output)
        .with_context(|| format!("cannot stage the Steam helper at {}", output.display()))?;
    Ok(())
}

fn build(workspace: &Path, target: &str, release: bool) -> Result<PathBuf> {
    let cargo = env::var_os("CARGO").unwrap_or_else(|| "cargo".into());
    let mut command = Command::new(&cargo);
    command.current_dir(workspace).args([
        "build",
        "--locked",
        "--package",
        HELPER,
        "--bin",
        HELPER,
        "--target",
        target,
    ]);
    if release {
        command.arg("--release");
    }
    let status = command
        .status()
        .context("cannot start the Steam helper build")?;
    ensure!(status.success(), "Steam helper build failed with {status}");

    let metadata = Command::new(cargo)
        .current_dir(workspace)
        .args(["metadata", "--locked", "--format-version", "1", "--no-deps"])
        .output()
        .context("cannot determine Cargo's target directory")?;
    ensure!(
        metadata.status.success(),
        "Cargo metadata failed: {}",
        String::from_utf8_lossy(&metadata.stderr)
    );
    let metadata: Value = serde_json::from_slice(&metadata.stdout)?;
    let output = metadata["target_directory"]
        .as_str()
        .context("missing Cargo target directory")?;
    let profile = if release { "release" } else { "debug" };
    let suffix = if target.contains("-windows-") {
        ".exe"
    } else {
        ""
    };
    Ok(Path::new(output)
        .join(target)
        .join(profile)
        .join(format!("{HELPER}{suffix}")))
}

#[cfg(target_os = "macos")]
fn sign_macos_helper(workspace: &Path, binary: &Path) -> Result<()> {
    use tauri_macos_sign::Keychain;

    let identity = env::var("APPLE_SIGNING_IDENTITY").ok();
    let keychain = match (
        env::var_os("APPLE_CERTIFICATE"),
        env::var_os("APPLE_CERTIFICATE_PASSWORD"),
    ) {
        (Some(certificate), Some(password)) => {
            let keychain = Keychain::with_certificate(&certificate, &password)?;
            if let Some(identity) = identity {
                ensure!(
                    keychain.signing_identity().contains(&identity),
                    "the Apple certificate does not match APPLE_SIGNING_IDENTITY"
                );
            }
            keychain
        },
        (None, None) => match identity {
            Some(identity) => Keychain::with_signing_identity(identity),
            None => return Ok(()),
        },
        _ => anyhow::bail!("APPLE_CERTIFICATE and APPLE_CERTIFICATE_PASSWORD must be set together"),
    };
    let entitlements = workspace.join("app/src-tauri/steam-helper.entitlements");
    keychain.sign(binary, Some(&entitlements), true)?;
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn sign_macos_helper(_workspace: &Path, _binary: &Path) -> Result<()> {
    anyhow::bail!("signing the macOS Steam helper requires a macOS build host")
}

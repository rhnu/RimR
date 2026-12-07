use std::{
    env, fs, io,
    path::{Path, PathBuf},
};

use tempfile::TempDir;
use tokio::process::Command;

use crate::{AppError, AppErrorCode, AppResult};

const HELPER: &str = "rimr-steam-native";

#[cfg(target_os = "windows")]
const LIBRARY_PATHS: &[&str] = &[
    "steam_api64.dll",
    "RimWorldWin64_Data/Plugins/x86_64/steam_api64.dll",
    "RimWorldWin64_Data/Plugins/steam_api64.dll",
];

#[cfg(target_os = "linux")]
const LIBRARY_PATHS: &[&str] = &[
    "libsteam_api.so",
    "RimWorldLinux_Data/Plugins/x86_64/libsteam_api.so",
    "RimWorldLinux_Data/Plugins/libsteam_api.so",
];

#[cfg(target_os = "macos")]
const LIBRARY_PATHS: &[&str] = &[
    "Contents/MacOS/libsteam_api.dylib",
    "RimWorld.app/Contents/MacOS/libsteam_api.dylib",
    "Contents/PlugIns/steam_api.bundle/Contents/MacOS/libsteam_api.dylib",
    "RimWorldMac.app/Contents/PlugIns/steam_api.bundle/Contents/MacOS/libsteam_api.dylib",
];

pub(crate) struct NativeCommand {
    pub(crate) command: Command,
    // Keep the child files alive through its exit, including cancellation.
    _runtime_dir: TempDir,
}

pub(crate) fn native_command(game_dir: &Path) -> AppResult<NativeCommand> {
    let helper_name = format!("{HELPER}{}", env::consts::EXE_SUFFIX);
    let app = env::current_exe().map_err(|error| {
        AppError::new(
            AppErrorCode::SteamUnavailable,
            "cannot locate the RimR executable",
        )
        .with_source(error)
    })?;
    let helper = app.with_file_name(&helper_name);
    let library = game_steam_library(game_dir)?;
    let runtime_dir = tempfile::Builder::new()
        .prefix("rimr-steam-")
        .tempdir()
        .map_err(|error| {
            AppError::new(
                AppErrorCode::SteamUnavailable,
                "cannot create the Steam helper's temporary directory",
            )
            .with_source(error)
        })?;
    let runtime_helper = runtime_dir.path().join(helper_name);
    let library_name = library
        .file_name()
        .expect("Steam library paths name a file");
    let runtime_library = runtime_dir.path().join(library_name);

    stage_helper(&helper, &runtime_helper)?;
    fs::copy(&library, &runtime_library).map_err(|error| {
        runtime_error("cannot prepare the RimWorld Steam library", library, error)
    })?;

    let mut command = Command::new(runtime_helper);
    command
        .current_dir(runtime_dir.path())
        .env_remove("SteamAppId")
        .env_remove("SteamGameId")
        .env_remove("SteamOverlayGameId");
    #[cfg(target_os = "windows")]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    #[cfg(target_os = "linux")]
    command
        .env("LD_LIBRARY_PATH", runtime_dir.path())
        .env("LD_BIND_NOW", "1")
        .env_remove("LD_PRELOAD")
        .env_remove("LD_AUDIT");
    #[cfg(target_os = "macos")]
    for (key, _) in env::vars_os() {
        if key.as_encoded_bytes().starts_with(b"DYLD_") {
            command.env_remove(key);
        }
    }

    Ok(NativeCommand {
        command,
        _runtime_dir: runtime_dir,
    })
}

fn game_steam_library(game_dir: &Path) -> AppResult<PathBuf> {
    for relative in LIBRARY_PATHS {
        let path = game_dir.join(relative);
        match fs::metadata(&path) {
            Ok(info) if info.is_file() => return Ok(path),
            Ok(_) => {},
            Err(error) if error.kind() == io::ErrorKind::NotFound => {},
            Err(error) => {
                return Err(runtime_error(
                    "cannot read the RimWorld Steam library",
                    path,
                    error,
                ));
            },
        }
    }

    Err(AppError::new(
        AppErrorCode::SteamUnavailable,
        "the configured RimWorld installation has no native Steam library",
    )
    .with_path(game_dir.to_path_buf()))
}

#[cfg(not(target_os = "linux"))]
fn stage_helper(source: &Path, destination: &Path) -> AppResult<()> {
    fs::copy(source, destination)
        .map_err(|error| runtime_error("cannot prepare the RimR Steam helper", source, error))?;
    Ok(())
}

#[cfg(target_os = "linux")]
fn stage_helper(source: &Path, destination: &Path) -> AppResult<()> {
    use std::os::unix::fs::OpenOptionsExt;

    use flate2::read::GzDecoder;

    let source = source.with_extension("gz");
    let file = fs::File::open(&source)
        .map_err(|error| runtime_error("cannot open the RimR Steam helper", &source, error))?;
    let mut destination = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o700)
        .open(destination)
        .map_err(|error| {
            runtime_error("cannot create the RimR Steam helper", destination, error)
        })?;
    io::copy(&mut GzDecoder::new(file), &mut destination)
        .map_err(|error| runtime_error("cannot unpack the RimR Steam helper", source, error))?;
    Ok(())
}

fn runtime_error(message: &str, path: impl Into<PathBuf>, error: io::Error) -> AppError {
    AppError::new(AppErrorCode::SteamUnavailable, message)
        .with_path(path.into())
        .with_source(error)
}

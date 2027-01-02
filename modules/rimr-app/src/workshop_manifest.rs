use std::{
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

use rimr_steam::{
    RIMWORLD_APP_ID, WorkshopManifest, appworkshop_acf_from_mods_dir, appworkshop_acf_path,
    parse_appworkshop_acf,
};

use crate::{
    app_config::PathsConfig,
    error::{AppError, AppErrorCode, AppResult},
};

#[derive(Default)]
pub(crate) struct ManifestSource {
    pub path: Option<PathBuf>,
    pub manifest: Option<WorkshopManifest>,
}

pub(crate) async fn load(roots: &PathsConfig) -> AppResult<Option<WorkshopManifest>> {
    Ok(load_with_path(roots).await?.manifest)
}

pub(crate) async fn load_with_path(roots: &PathsConfig) -> AppResult<ManifestSource> {
    let configured = if let Some(dir) = &roots.workshop_mods_dir {
        // A custom location is not evidence that another Steam library owns these copies.
        let Some(path) = appworkshop_acf_from_mods_dir(dir) else {
            return Ok(ManifestSource::default());
        };
        Some(path)
    } else {
        roots.game_dir.as_deref().and_then(game_library_manifest)
    };

    tokio::task::spawn_blocking(move || {
        let path = match configured {
            Some(path) => path,
            None => match detect_manifest()? {
                Some(path) => path,
                None => return Ok(ManifestSource::default()),
            },
        };
        tracing::debug!(?path, "reading Steam Workshop manifest");
        let manifest = match fs::read_to_string(&path) {
            Ok(content) => Some(parse_appworkshop_acf(&content).map_err(|error| {
                AppError::new(
                    AppErrorCode::SourceIo,
                    "failed to parse Steam Workshop manifest",
                )
                .with_path(path.clone())
                .with_source(error)
            })?),
            Err(error) if error.kind() == ErrorKind::NotFound => None,
            Err(error) => return Err(AppError::io(AppErrorCode::SourceIo, path, error)),
        };
        Ok(ManifestSource {
            path: Some(path),
            manifest,
        })
    })
    .await
    .map_err(|error| {
        AppError::new(AppErrorCode::Internal, "Workshop manifest task failed").with_source(error)
    })?
}

fn game_library_manifest(game_dir: &Path) -> Option<PathBuf> {
    let common = game_dir.ancestors().find(|path| {
        path.file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("common"))
    })?;
    let steamapps = common.parent()?;
    if !steamapps.file_name()?.eq_ignore_ascii_case("steamapps") {
        return None;
    }
    Some(appworkshop_acf_path(steamapps.parent()?))
}

fn detect_manifest() -> AppResult<Option<PathBuf>> {
    let directories = match steamlocate::locate_all() {
        Ok(directories) => directories,
        Err(steamlocate::Error::FailedLocate(_) | steamlocate::Error::InvalidSteamDir(_)) => {
            return Ok(None);
        },
        Err(error) => return Err(detection_error(error)),
    };
    let mut failure = None;
    for dir in directories {
        match dir.find_app(RIMWORLD_APP_ID) {
            Ok(Some((_, library))) => return Ok(Some(appworkshop_acf_path(library.path()))),
            Ok(None) => {},
            Err(error) => failure = Some(error),
        }
    }
    match failure {
        Some(error) => Err(detection_error(error)),
        None => Ok(None),
    }
}

fn detection_error(error: steamlocate::Error) -> AppError {
    AppError::new(
        AppErrorCode::PathAutodetectFailed,
        "failed to locate RimWorld's Steam library",
    )
    .with_source(error)
}

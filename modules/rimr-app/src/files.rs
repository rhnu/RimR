//! Local path configuration and atomic file output. Library data lives in SQLite.
use std::{io::Write, path::Path};

use serde::{Deserialize, Serialize};

use crate::{AppError, AppErrorCode, AppResult, app_config::AppConfig, error::invalid};

const CONFIG_VERSION: u32 = 2;

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct ConfigDocument {
    schema_version: u32,
    config: AppConfig,
}

/// Version 1 points at the JSON library. Version 2 requires an existing database.
pub(crate) fn load_config(path: &Path) -> AppResult<(AppConfig, bool)> {
    let document: ConfigDocument = read_json(path)?;
    let needs_upgrade = match document.schema_version {
        1 => true,
        CONFIG_VERSION => false,
        _ => {
            return Err(
                invalid("unsupported configuration schema version").with_path(path.to_owned())
            );
        },
    };
    document.config.validate()?;
    Ok((document.config, needs_upgrade))
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn save_config(path: &Path, config: &AppConfig) -> AppResult<()> {
    config.validate()?;
    atomic_json(
        path,
        &ConfigDocument {
            schema_version: CONFIG_VERSION,
            config: config.clone(),
        },
    )
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> AppResult<T> {
    let bytes = std::fs::read(path)
        .map_err(|source| AppError::io(AppErrorCode::ConfigReadFailed, path, source))?;
    serde_json::from_slice(&bytes).map_err(|source| {
        AppError::new(AppErrorCode::Json, "document is invalid")
            .with_path(path.to_path_buf())
            .with_source(source)
    })
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn atomic_json(path: &Path, value: &impl Serialize) -> AppResult<()> {
    let bytes = serde_json::to_vec_pretty(value)?;
    atomic_write(path, &bytes)
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn atomic_write(path: &Path, bytes: &[u8]) -> AppResult<()> {
    let parent = path
        .parent()
        .ok_or_else(|| invalid("output path has no parent directory"))?;
    std::fs::create_dir_all(parent)
        .map_err(|source| AppError::io(AppErrorCode::ConfigWriteFailed, parent, source))?;
    let mut temporary = tempfile::NamedTempFile::new_in(parent)
        .map_err(|source| AppError::io(AppErrorCode::ConfigWriteFailed, parent, source))?;
    temporary
        .write_all(bytes)
        .and_then(|()| temporary.as_file().sync_all())
        .map_err(|source| AppError::io(AppErrorCode::ConfigWriteFailed, path, source))?;
    temporary
        .persist(path)
        .map_err(|error| AppError::io(AppErrorCode::ConfigWriteFailed, path, error.error))?;
    Ok(())
}

//! Select the storage location and prepare it before exposing any app state.
use std::path::{Path, PathBuf};

use crate::{
    AppError, AppErrorCode, AppResult,
    app_config::{AppConfig, default_data_dir},
    files,
    storage::{self, OpenMode},
};

pub(crate) fn run(config_path: &Path) -> AppResult<AppConfig> {
    let exists = config_path
        .try_exists()
        .map_err(|err| AppError::io(AppErrorCode::ConfigReadFailed, config_path, err))?;
    let (config, mode) = if exists {
        let (config, upgrade) = files::load_config(config_path)?;
        (
            config,
            if upgrade {
                OpenMode::UpgradeJson
            } else {
                OpenMode::Existing
            },
        )
    } else {
        let mut config = AppConfig::default();
        config.paths.rimr_data_dir = default_data_dir();
        (config, OpenMode::NewOrSelected)
    };
    storage::prepare(&data_dir(&config)?, mode)?;
    // If interrupted after database publication, the next attempt recognizes
    // the database before considering the snapshot again.
    if mode != OpenMode::Existing {
        files::save_config(config_path, &config)?;
    }
    Ok(config)
}

pub(crate) fn data_dir(config: &AppConfig) -> AppResult<PathBuf> {
    config.validate()?;
    config
        .paths
        .rimr_data_dir
        .clone()
        .or_else(default_data_dir)
        .ok_or_else(|| {
            AppError::new(
                AppErrorCode::PathNotConfigured,
                "RimR data directory is unavailable",
            )
        })
}

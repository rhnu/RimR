use std::{
    collections::HashMap,
    io::{ErrorKind, Read},
};

use rimr_core::SourceKind;
use rimr_steam::workshop_file_id_from_mod_path;

use super::AppState;
use crate::{
    dto::{
        LoadPlayerLogRequest, LogEntryDto, LogLevelDto, LogSourceDto, PlayerLogDto,
        SteamWorkshopLogDto, SteamWorkshopLogEntryDto,
    },
    error::{AppError, AppErrorCode, AppResult},
};

impl AppState {
    /// Loads Workshop installation metadata and adds names from the catalog.
    ///
    /// # Errors
    /// Returns an error if session access fails or an existing manifest cannot be read or parsed.
    pub async fn load_steam_workshop_log(&self) -> AppResult<SteamWorkshopLogDto> {
        tracing::info!("loading Steam workshop log");

        let roots = self.get_config()?.paths;
        let source = crate::workshop_manifest::load_with_path(&roots).await?;
        let acf_path = source
            .path
            .map_or_else(String::new, |path| path.to_string_lossy().into_owned());
        let Some(manifest) = source.manifest else {
            return Ok(SteamWorkshopLogDto {
                entries: Vec::new(),
                acf_path,
                total_installed: 0,
                found: false,
            });
        };

        let state = self.read_state()?;
        let catalog = state
            .workspace
            .catalog()
            .filter(|_| state.config.paths == roots);
        let by_id: HashMap<_, _> = catalog
            .into_iter()
            .flat_map(rimr_core::ModCatalog::iter_sources)
            .filter(|source| source.source_kind == SourceKind::Workshop)
            .filter_map(|source| {
                let id = workshop_file_id_from_mod_path(source.source_key.as_str())?;
                Some((id.numeric(), source))
            })
            .collect();

        let mut total_installed = 0_u32;
        let mut entries: Vec<_> = manifest
            .into_items()
            .map(|(id, item)| {
                let source = by_id.get(&id);
                let installed = item.installed.is_some();
                if installed {
                    total_installed = total_installed.saturating_add(1);
                }
                let details = item.details.unwrap_or_default();
                SteamWorkshopLogEntryDto {
                    published_file_id: id.to_string(),
                    mod_name: source.and_then(|m| m.name.as_deref()).map(str::to_owned),
                    package_id: source
                        .filter(|m| !m.package_id.is_sentinel())
                        .map(|m| m.package_id.to_string()),
                    installed,
                    time_updated_ms: item
                        .installed
                        .as_ref()
                        .and_then(|version| version.updated_at_ms),
                    manifest: item.installed.and_then(|version| version.manifest),
                    time_touched_ms: details.touched_at_ms,
                    latest_manifest: details.latest_manifest,
                    latest_time_updated_ms: details.latest_updated_at_ms,
                }
            })
            .collect();
        drop(state);

        entries.sort_unstable_by(|a, b| {
            b.time_updated_ms
                .cmp(&a.time_updated_ms)
                .then_with(|| b.installed.cmp(&a.installed))
                .then_with(|| a.published_file_id.cmp(&b.published_file_id))
        });

        tracing::info!(
            entries = entries.len(),
            total_installed,
            "Steam workshop log loaded"
        );
        Ok(SteamWorkshopLogDto {
            entries,
            acf_path,
            total_installed,
            found: true,
        })
    }

    /// Loads and parses the requested player log.
    ///
    /// # Errors
    /// Returns an error if the data directory is missing, the log cannot be read, or its background task fails.
    pub async fn load_player_log(&self, request: LoadPlayerLogRequest) -> AppResult<PlayerLogDto> {
        use crate::player_log::{self, LogSource};

        let source = match request.source {
            LogSourceDto::PlayerLog => LogSource::PlayerLog,
            LogSourceDto::PlayerPrevLog => LogSource::PlayerPrevLog,
        };

        tracing::info!(source = source.file_name(), "loading player log");

        let game_data_dir = self.get_config()?.paths.game_data_dir.ok_or_else(|| {
            AppError::new(
                AppErrorCode::PathNotConfigured,
                "gameDataDir is not configured",
            )
        })?;

        let (log_path, content, metadata) = tokio::task::spawn_blocking(move || {
            let file_name = source.file_name();
            let (log_path, file) = crate::game_launch::open_player_log(&game_data_dir, file_name);
            let (content, metadata) = file
                .and_then(|mut file| {
                    let mut content = String::new();
                    file.read_to_string(&mut content)?;
                    Ok((content, file.metadata()?))
                })
                .map_err(|error| {
                    let app_error = if error.kind() == ErrorKind::NotFound {
                        AppError::new(AppErrorCode::PathInvalid, format!("{file_name} not found"))
                    } else {
                        AppError::new(AppErrorCode::SourceIo, "failed to read player log")
                    };
                    app_error.with_source(error).with_path(log_path.clone())
                })?;
            Ok::<_, AppError>((log_path, content, metadata))
        })
        .await
        .map_err(|e| AppError::new(AppErrorCode::Internal, "operation failed").with_source(e))??;

        let file_size_bytes = metadata.len();
        let modified_at_ms = metadata
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map_or(0, |d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX));

        let result = player_log::parse_player_log(&content);

        let dto = PlayerLogDto {
            entries: result
                .entries
                .into_iter()
                .map(|e| LogEntryDto {
                    line_number: e.line_number,
                    level: match e.level {
                        player_log::LogLevel::Info => LogLevelDto::Info,
                        player_log::LogLevel::Warning => LogLevelDto::Warning,
                        player_log::LogLevel::Error => LogLevelDto::Error,
                        player_log::LogLevel::Exception => LogLevelDto::Exception,
                    },
                    text: e.text,
                    is_stack_trace: e.is_stack_trace,
                    ref_id: e.ref_id,
                    duplicate_ref: e.duplicate_ref,
                })
                .collect(),
            total_lines: result.total_lines,
            error_count: result.error_count,
            warning_count: result.warning_count,
            exception_count: result.exception_count,
            source: request.source,
            file_path: log_path.to_string_lossy().into_owned(),
            file_size_bytes,
            modified_at_ms,
        };

        tracing::info!(
            path = ?log_path,
            total_lines = dto.total_lines,
            errors = dto.error_count,
            warnings = dto.warning_count,
            exceptions = dto.exception_count,
            "player log loaded"
        );

        Ok(dto)
    }
}

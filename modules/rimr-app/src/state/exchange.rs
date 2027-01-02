//! File commands decode and validate outside the storage transaction.
use std::path::{Path, PathBuf};

use super::AppState;
use crate::{
    AppClock, RimrFileSerializer,
    dto::{
        self, ExportGameConfigBackupDto, ExportGameConfigBackupRequest,
        ExportLibrarySettingsFileDto, ExportLibrarySettingsFileRequest, ExportModListFileDto,
        ExportModListFileRequest, ImportGameConfigBackupDto, ImportGameConfigBackupRequest,
        ImportLibrarySettingsFileRequest, ImportModListFileRequest, LibrarySettingsDto, ModListDto,
    },
    error::{AppError, AppErrorCode, AppResult},
    files,
    services::new_list,
    storage::LibraryStore,
};

impl AppState {
    /// Serializes the loaded game configuration and optionally writes a backup file.
    ///
    /// # Errors
    /// Returns an error if configuration is not loaded, session access fails, or export or file writing fails.
    pub async fn export_game_config_backup(
        &self,
        request: ExportGameConfigBackupRequest,
    ) -> AppResult<ExportGameConfigBackupDto> {
        tracing::info!(
            has_output_path = request.output_path.is_some(),
            "exporting game config backup"
        );
        let _operation = self.operations.lock().await;
        let (list, config) = {
            let state = self.read_state()?;
            let list = state.workspace.active_mods().cloned().ok_or_else(|| {
                AppError::new(AppErrorCode::StateMissing, "active mod list is not loaded")
            })?;
            let config = state.workspace.mods_config().cloned().ok_or_else(|| {
                AppError::new(AppErrorCode::StateMissing, "ModsConfig.xml is not loaded")
            })?;
            (list, config)
        };
        let serializer = RimrFileSerializer::new(&AppClock);
        let result = serializer.export_game_config_backup(&list, &config, request.note)?;
        if let Some(path) = &request.output_path {
            write_text(path, &result.json)?;
            tracing::info!(path = ?path, "game config backup written");
        }
        Ok(dto::export_game_config_backup(&result, request.output_path))
    }

    /// Reads and validates an imported game configuration backup.
    ///
    /// # Errors
    /// Returns an error if input is missing, unreadable, or not a valid backup.
    pub async fn import_game_config_backup(
        &self,
        request: ImportGameConfigBackupRequest,
    ) -> AppResult<ImportGameConfigBackupDto> {
        tracing::info!(
            has_input_path = request.input_path.is_some(),
            has_json = request.json.is_some(),
            "importing game config backup"
        );
        let bytes = read_import_input(request.input_path, request.json).await?;
        let serializer = RimrFileSerializer::new(&AppClock);
        let file = serializer.import_game_config_backup(&bytes)?;
        tracing::info!("game config backup imported");
        Ok(ImportGameConfigBackupDto {
            file: dto::game_config_backup(&file),
        })
    }

    /// Serializes a stored mod list and optionally writes its portable file.
    ///
    /// # Errors
    /// Returns an error if the data directory, stored list, serialization, or output file is unavailable.
    pub async fn export_mod_list_file(
        &self,
        request: ExportModListFileRequest,
    ) -> AppResult<ExportModListFileDto> {
        tracing::info!(
            mod_list_id = ?request.mod_list_id,
            has_output_path = request.output_path.is_some(),
            "exporting mod list file"
        );
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let mod_list = LibraryStore::at(&data_dir)
            .list(request.mod_list_id.map(|id| id.parse()).transpose()?)?;
        let game_version = self
            .read_state()?
            .workspace
            .mods_config()
            .map(|config| config.version.to_string());
        let serializer = RimrFileSerializer::new(&AppClock);
        let exported = serializer.export_mod_list(&mod_list, game_version)?;
        let file = dto::mod_list_file_from_core(&exported.file);
        let json = exported.json;
        if let Some(path) = &request.output_path {
            write_text(path, &json)?;
            tracing::info!(path = ?path, "mod list file written");
        }
        Ok(ExportModListFileDto {
            file,
            json,
            output_path: request.output_path,
        })
    }

    /// Imports a portable mod list into local storage.
    ///
    /// # Errors
    /// Returns an error if input is missing or invalid, the data directory is unavailable, or storage fails.
    pub async fn import_mod_list_file(
        &self,
        request: ImportModListFileRequest,
    ) -> AppResult<ModListDto> {
        let _operation = self.operations.lock().await;
        tracing::info!(
            has_input_path = request.input_path.is_some(),
            has_json = request.json.is_some(),
            "importing mod list file"
        );
        let bytes = read_import_input(request.input_path, request.json).await?;
        let serializer = RimrFileSerializer::new(&AppClock);
        let file = serializer.import_mod_list(&bytes)?;
        let data_dir = self.rimr_data_dir()?;
        let list = file.mod_list;
        let imported =
            LibraryStore::at(&data_dir).create(new_list(list.name.clone(), Some(list), None))?;
        tracing::info!(mod_list_id = %imported.id, "mod list imported");
        Ok(dto::mod_list_from_core(&imported))
    }

    /// Serializes local settings and optionally writes their portable file.
    ///
    /// # Errors
    /// Returns an error if the data directory, settings, serialization, or output file is unavailable.
    pub async fn export_library_settings_file(
        &self,
        request: ExportLibrarySettingsFileRequest,
    ) -> AppResult<ExportLibrarySettingsFileDto> {
        tracing::info!(
            has_output_path = request.output_path.is_some(),
            "exporting library settings file"
        );
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let mut settings = LibraryStore::at(&data_dir).settings()?;
        if !request.include_diagnostic_suppressions.unwrap_or(false) {
            settings.diagnostic_suppressions.clear();
        }
        let serializer = RimrFileSerializer::new(&AppClock);
        let exported = serializer.export_library_settings(&settings)?;
        let file = dto::library_settings_file_from_core(&exported.file);
        let json = exported.json;
        if let Some(path) = &request.output_path {
            write_text(path, &json)?;
            tracing::info!(path = ?path, "library settings file written");
        }
        Ok(ExportLibrarySettingsFileDto {
            file,
            json,
            output_path: request.output_path,
        })
    }

    /// Merges imported settings into the local library.
    ///
    /// # Errors
    /// Returns an error if input is missing or invalid, the data directory is unavailable, or storage fails.
    pub async fn import_library_settings_file(
        &self,
        request: ImportLibrarySettingsFileRequest,
    ) -> AppResult<LibrarySettingsDto> {
        let _operation = self.operations.lock().await;
        tracing::info!(
            has_input_path = request.input_path.is_some(),
            has_json = request.json.is_some(),
            "importing library settings file"
        );
        let bytes = read_import_input(request.input_path, request.json).await?;
        let serializer = RimrFileSerializer::new(&AppClock);
        let file = serializer.import_library_settings(&bytes)?;
        let data_dir = self.rimr_data_dir()?;
        let merged = LibraryStore::at(&data_dir).import_settings(file.settings)?;
        tracing::info!(aliases = merged.aliases.len(), "library settings imported");
        Ok(dto::library_settings_from_core(&merged))
    }
}

async fn read_import_input(
    input_path: Option<PathBuf>,
    json: Option<String>,
) -> AppResult<Vec<u8>> {
    if let Some(json) = json {
        return Ok(json.into_bytes());
    }
    if let Some(path) = input_path {
        return tokio::fs::read(&path).await.map_err(|error| {
            AppError::new(AppErrorCode::Json, "operation failed")
                .with_source(error)
                .with_path(path)
        });
    }
    Err(AppError::new(
        AppErrorCode::Json,
        "inputPath or json is required",
    ))
}

fn write_text(path: &Path, text: &str) -> AppResult<()> {
    files::atomic_write(path, text.as_bytes())
}

use rimr_core::{ActiveModList, ModCatalog, PackageId, flatten_active_mods};

use super::AppState;
use crate::{
    dto::{
        self, ActiveListLoadDto, ActiveListWriteDto, ApplyModListDto, ApplyModListRequest,
        CreateModListRequest, DeleteModListRequest, LibraryDto, LibrarySettingsDto, ModListDto,
        ModListIndexDto, SaveLibrarySettingsRequest, SaveModListRequest, SetCurrentModListRequest,
        ValidateActiveOrderRequest, ValidateOrderDto,
    },
    error::{AppError, AppErrorCode, AppResult},
    services::{initial_list, new_list},
    source::FsModSource,
    storage::LibraryStore,
};

impl AppState {
    /// Loads the game configuration into the current session.
    ///
    /// # Errors
    /// Returns an error if paths are missing, the configuration cannot be loaded, or session access fails.
    pub async fn load_active_list(&self) -> AppResult<ActiveListLoadDto> {
        let _operation = self.operations.lock().await;
        tracing::info!("loading active mod list");
        let roots = self.source_roots()?;
        let source = FsModSource::new(roots);
        let catalog = self.read_state()?.workspace.catalog().cloned();
        let result = crate::services::load_active_list(&source, catalog.as_ref()).await?;
        let dto = dto::active_load(&result);
        tracing::info!(
            active_mods = dto.active_mods.len(),
            "active mod list loaded"
        );
        let mut state = self.write_state()?;
        state.workspace.replace_game_config(result.config);
        Ok(dto)
    }

    /// Validates the requested order against the current catalog.
    ///
    /// # Errors
    /// Returns an error if session access fails or the catalog is unavailable.
    pub fn validate_active_order(
        &self,
        request: ValidateActiveOrderRequest,
    ) -> AppResult<ValidateOrderDto> {
        tracing::info!(
            active_mods = request.active_mods.len(),
            "validating active order"
        );
        let result = self
            .read_state()?
            .workspace
            .validate_active_order(request.active_mods)?;
        tracing::info!(
            errors = result.report.errors.len(),
            warnings = result.report.warnings.len(),
            infos = result.report.infos.len(),
            "active order validation complete"
        );
        Ok(dto::validate_order(&result))
    }

    /// Loads the local library, creating its initial mod list when needed.
    ///
    /// # Errors
    /// Returns an error if paths or initial active mods are missing, storage fails, or session access fails.
    pub async fn load_library(&self) -> AppResult<LibraryDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let library = LibraryStore::at(&data_dir).load(|| {
            let state = self.read_state()?;
            let active = state
                .workspace
                .active_mods()
                .map(|list| dto::packages(list.as_slice()));
            Ok(initial_list(active.as_deref(), state.workspace.catalog()))
        })?;
        Ok(dto::library_from_core(
            &library,
            &data_dir.display().to_string(),
        ))
    }

    /// # Errors
    /// Returns a conflict for stale settings or an error if the settings transaction fails.
    pub async fn save_library_settings(
        &self,
        request: SaveLibrarySettingsRequest,
    ) -> AppResult<LibrarySettingsDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let settings = LibraryStore::at(&data_dir)
            .save_settings(dto::library_settings_to_core(&request.settings)?)?;
        Ok(dto::library_settings_from_core(&settings))
    }

    /// # Errors
    /// Returns a source, parsing, validation, or state error if the operation cannot complete.
    pub async fn create_mod_list(&self, request: CreateModListRequest) -> AppResult<ModListDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let base = request
            .base_mod_list
            .map(|list| dto::mod_list_to_core(&list))
            .transpose()?;
        let list = new_list(request.name, base, self.read_state()?.workspace.catalog());
        let list = LibraryStore::at(&data_dir).create(list)?;
        Ok(dto::mod_list_from_core(&list))
    }

    /// # Errors
    /// Returns a source, parsing, validation, or state error if the operation cannot complete.
    pub async fn save_mod_list(&self, request: SaveModListRequest) -> AppResult<ModListDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let list = LibraryStore::at(&data_dir).save(dto::mod_list_to_core(&request.mod_list)?)?;
        Ok(dto::mod_list_from_core(&list))
    }

    /// # Errors
    /// Returns a source, parsing, validation, or state error if the operation cannot complete.
    pub async fn delete_mod_list(
        &self,
        request: DeleteModListRequest,
    ) -> AppResult<ModListIndexDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let index = LibraryStore::at(&data_dir).remove(request.mod_list_id.parse()?)?;
        Ok(dto::mod_list_index_from_core(&index))
    }

    /// # Errors
    /// Returns a source, parsing, validation, or state error if the operation cannot complete.
    pub async fn set_current_mod_list(
        &self,
        request: SetCurrentModListRequest,
    ) -> AppResult<ModListDto> {
        let _operation = self.operations.lock().await;
        let data_dir = self.rimr_data_dir()?;
        let list = LibraryStore::at(&data_dir).select(request.mod_list_id.parse()?)?;
        Ok(dto::mod_list_from_core(&list))
    }

    /// Applies the requested draft order, skipping packages absent from the catalog.
    ///
    /// # Errors
    /// Returns an error if session access, path resolution, or writing the game configuration fails.
    pub async fn apply_mod_list_to_game(
        &self,
        request: ApplyModListRequest,
    ) -> AppResult<ApplyModListDto> {
        tracing::info!(mod_list_id = %request.mod_list.id, "applying mod list to game");
        let _operation = self.operations.lock().await;
        let mod_list = dto::mod_list_to_core(&request.mod_list)?;
        let projection = {
            let state = self.read_state()?;
            let catalog = state.workspace.catalog().ok_or_else(|| {
                AppError::new(AppErrorCode::StateMissing, "catalog is not loaded")
            })?;
            apply_projection(&flatten_active_mods(&mod_list.entries), catalog)
        };
        let saved = self
            .write_active_list_to_game(dto::active_list_from_strings(projection.active_mods))
            .await?;
        tracing::info!(
            mod_list_id = %mod_list.id,
            active_mods = saved.active_mods.len(),
            "mod list applied to game"
        );
        Ok(ApplyModListDto {
            mod_list_id: mod_list.id.to_string(),
            active_mods: saved.active_mods,
            skipped_missing_packages: projection.skipped_missing_packages,
            config: saved.config,
        })
    }

    async fn write_active_list_to_game(
        &self,
        list: ActiveModList,
    ) -> AppResult<ActiveListWriteDto> {
        tracing::info!(
            active_mods = list.as_slice().len(),
            "writing active list to game"
        );
        let roots = self.source_roots()?;
        let source = FsModSource::new(roots);
        let config = crate::services::write_active_list(&source, &list).await?;
        tracing::info!("mods config written");

        let dto = ActiveListWriteDto {
            active_mods: dto::packages(list.as_slice()),
            config: dto::mods_config(&config),
        };
        let mut state = self.write_state()?;
        state.workspace.replace_game_config(config);
        Ok(dto)
    }
}

#[derive(Debug, Clone)]
struct ApplyProjection {
    active_mods: Vec<String>,
    skipped_missing_packages: Vec<String>,
}

fn apply_projection(active_mods: &[String], catalog: &ModCatalog) -> ApplyProjection {
    let mut writeable = Vec::new();
    let mut skipped = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for package_id in active_mods {
        if let Some(load_id) = catalog.resolve_config_load_id(&PackageId::new(package_id)) {
            // An obsolete Workshop suffix and a plain ID can now select the same copy.
            if seen.insert(load_id) {
                writeable.push(package_id.clone());
            }
        } else {
            skipped.push(package_id.clone());
        }
    }
    ApplyProjection {
        active_mods: writeable,
        skipped_missing_packages: skipped,
    }
}

#[cfg(test)]
mod tests;

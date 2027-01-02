//! Runtime session state.

use crate::{
    domain::{ActiveModList, ModCatalog, PackageId},
    error::{AppError, AppErrorCode, AppResult},
    formats::ModsConfig,
    rules::ValidateOpts,
    services,
};

/// Application-owned runtime state for a `RimR` workspace session.
#[derive(Debug, Default)]
pub struct WorkspaceSession {
    catalog: Option<(ModCatalog, ValidateOpts)>,
    active_mods: Option<ActiveModList>,
    mods_config: Option<ModsConfig>,
}

impl WorkspaceSession {
    pub fn catalog(&self) -> Option<&ModCatalog> {
        self.catalog.as_ref().map(|(catalog, _)| catalog)
    }

    pub fn active_mods(&self) -> Option<&ActiveModList> { self.active_mods.as_ref() }

    pub fn mods_config(&self) -> Option<&ModsConfig> { self.mods_config.as_ref() }

    /// Publishes a completed scan without replacing loaded game state.
    pub fn replace_catalog(&mut self, catalog: ModCatalog, validation: ValidateOpts) {
        self.catalog = Some((catalog, validation));
    }

    /// Publishes game state without replacing the latest catalog.
    pub fn replace_game_config(&mut self, config: ModsConfig) {
        self.active_mods = Some(ActiveModList::from_slice(&config.active_mods));
        self.mods_config = Some(config);
    }

    pub fn clear(&mut self) {
        self.clear_catalog();
        self.active_mods = None;
        self.mods_config = None;
    }

    pub(crate) fn clear_catalog(&mut self) { self.catalog = None; }

    /// # Errors
    ///
    /// Returns a missing-session error if the catalog has not been loaded.
    pub fn validate_active_order(
        &self,
        active_mods: Vec<String>,
    ) -> AppResult<crate::services::ValidateOrderResult> {
        let (catalog, validation) = self
            .catalog
            .as_ref()
            .ok_or_else(|| AppError::new(AppErrorCode::StateMissing, "catalog is not loaded"))?;
        let ids = active_mods
            .into_iter()
            .map(|package_id| PackageId::new(&package_id))
            .collect::<Vec<_>>();
        let list = ActiveModList::from_slice(&ids);
        Ok(services::validate_order(catalog, &list, validation))
    }
}

#[cfg(test)]
mod tests;

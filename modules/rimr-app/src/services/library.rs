//! List creation, user-owned identities and edit conflicts.
use rimr_core::{
    ModCatalog, ModList, ModListId, mod_list_from_active_mods, mod_list_from_official_content,
    regenerate_entry_ids,
};

use crate::{AppError, AppErrorCode, AppResult};

pub(crate) fn initial_list(active: Option<&[String]>, catalog: Option<&ModCatalog>) -> ModList {
    let id = ModListId::new();
    match active {
        Some(ids) => mod_list_from_active_mods(id, "Default", ids),
        None => mod_list_from_official_content(id, "Default", catalog),
    }
}

pub(crate) fn new_list(
    name: String,
    base: Option<ModList>,
    catalog: Option<&ModCatalog>,
) -> ModList {
    let id = ModListId::new();
    if let Some(mut base) = base {
        base.id = id;
        base.name = name;
        base.revision = 0;
        regenerate_entry_ids(&mut base.entries);
        base
    } else {
        mod_list_from_official_content(id, name, catalog)
    }
}

pub(crate) fn next_revision(requested: u32, stored: u32) -> AppResult<u32> {
    if requested != stored {
        return Err(AppError::new(
            AppErrorCode::Conflict,
            "library data has changed; reload before saving",
        ));
    }
    stored
        .checked_add(1)
        .ok_or_else(|| AppError::new(AppErrorCode::Internal, "revision exhausted"))
}

#[cfg(test)]
mod tests;

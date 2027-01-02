//! One-way conversion of the 0.5.4 library. Never consulted by ordinary reads.
use std::path::Path;

use rimr_core::{LibrarySettings, ModList, ModListId};
use rusqlite::Connection;
use serde::Deserialize;

use super::{lists, settings};
use crate::{
    AppResult,
    error::invalid,
    files::read_json,
    validation::{validate_mod_list, validate_settings},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SnapshotV1 {
    schema_version: u32,
    settings: LibrarySettings,
    mod_lists: Vec<ModList>,
    current_mod_list_id: Option<ModListId>,
}

impl SnapshotV1 {
    fn validate(&self) -> AppResult<()> {
        if self.schema_version != 1 {
            return Err(invalid("unsupported JSON library version"));
        }
        if self
            .current_mod_list_id
            .map_or(!self.mod_lists.is_empty(), |id| {
                !self.mod_lists.iter().any(|list| list.id == id)
            })
        {
            return Err(invalid("invalid current mod list reference"));
        }
        validate_settings(&self.settings)?;
        for list in &self.mod_lists {
            validate_mod_list(list)?;
        }
        Ok(())
    }
}

/// SQL constraints check global IDs. Compare the reconstructed domain objects
/// before publishing, including ordered bindings and entries in nested groups.
pub(super) fn import(conn: &mut Connection, path: &Path) -> AppResult<()> {
    let source: SnapshotV1 = read_json(path)?;
    source.validate()?;
    let tx = conn.transaction()?;
    settings::write_changes(&tx, &LibrarySettings::default(), &source.settings)?;
    for list in &source.mod_lists {
        lists::insert(&tx, list)?;
    }
    lists::select(&tx, source.current_mod_list_id)?;
    let index = lists::index(&tx)?;
    if index.current_mod_list_id != source.current_mod_list_id
        || index
            .mod_lists
            .iter()
            .map(|item| item.id)
            .ne(source.mod_lists.iter().map(|item| item.id))
        || settings::read(&tx)? != source.settings
    {
        return Err(invalid("library contents changed during migration"));
    }
    for list in &source.mod_lists {
        if lists::read(&tx, list.id)? != *list {
            return Err(invalid(format!(
                "list {} changed during migration",
                list.id
            )));
        }
    }
    tx.commit()?;
    tracing::info!(
        lists = source.mod_lists.len(),
        aliases = source.settings.aliases.len(),
        tags = source.settings.tag_defs.len(),
        "verified migrated library"
    );
    Ok(())
}

#[cfg(test)]
mod tests;

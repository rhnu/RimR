//! Validation shared by storage, snapshot conversion and portable codecs.
use std::collections::HashSet;

use rimr_core::{LibrarySettings, ModList, ModListEntry, identity_key};

use crate::{AppResult, error::invalid};

pub(crate) fn validate_mod_list(list: &ModList) -> AppResult<()> {
    let mut ids = HashSet::new();
    for entry in &list.entries {
        let id = match entry {
            ModListEntry::Mod { id, identity, .. } => {
                validate_load_id(&identity.package_id)?;
                id
            },
            ModListEntry::Separator { id, .. } => id,
            ModListEntry::Group { id, entries, .. } => {
                for child in entries {
                    validate_load_id(&child.identity.package_id)?;
                    if !ids.insert(child.id) {
                        return Err(invalid("duplicate entry ID"));
                    }
                }
                id
            },
        };
        if !ids.insert(*id) {
            return Err(invalid("duplicate entry ID"));
        }
    }
    Ok(())
}

fn validate_load_id(id: &str) -> AppResult<()> {
    if id.trim().is_empty() {
        return Err(invalid("empty mod load ID"));
    }
    Ok(())
}

pub(crate) fn validate_settings(settings: &LibrarySettings) -> AppResult<()> {
    let mut suppression_keys = HashSet::new();
    for suppression in &settings.diagnostic_suppressions {
        if !suppression.is_valid() || !suppression_keys.insert(&suppression.key) {
            return Err(invalid("invalid or duplicate diagnostic suppression"));
        }
    }
    let mut tags = HashSet::new();
    for tag in &settings.tag_defs {
        if !tags.insert(tag.id) {
            return Err(invalid("duplicate tag ID"));
        }
    }
    if settings
        .mod_tags
        .iter()
        .any(|binding| binding.tag_ids.iter().any(|id| !tags.contains(id)))
    {
        return Err(invalid("tag binding refers to a missing tag"));
    }
    let mut aliases = HashSet::new();
    for alias in &settings.aliases {
        let key = identity_key(&alias.identity);
        if alias.identity.package_id.trim().is_empty() || !aliases.insert(key) {
            return Err(invalid("duplicate or empty alias package ID"));
        }
    }
    let mut bindings = HashSet::new();
    for binding in &settings.mod_tags {
        let key = identity_key(&binding.identity);
        if binding.identity.package_id.trim().is_empty() || !bindings.insert(key) {
            return Err(invalid("duplicate or empty tag-binding package ID"));
        }
        let mut references = HashSet::new();
        if binding.tag_ids.iter().any(|id| !references.insert(*id)) {
            return Err(invalid("duplicate tag reference"));
        }
    }
    Ok(())
}

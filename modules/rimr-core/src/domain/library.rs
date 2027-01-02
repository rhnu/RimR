//! Library and mod list domain types.
//!
//! Entries own list structure and order; persistence belongs to the application.

use serde::{Deserialize, Serialize};

use crate::{
    diagnostics::DiagnosticSuppression,
    domain::{EntryId, ModCatalog, ModListId, TagId},
};

/// Base-game Core package id.
const CORE_PACKAGE_ID: &str = "ludeon.rimworld";

/// `RimWorld` DLC package ids (excluding base game `ludeon.rimworld`).
const RIMWORLD_DLC_PACKAGE_IDS: &[&str] = &[
    "ludeon.rimworld.royalty",
    "ludeon.rimworld.ideology",
    "ludeon.rimworld.biotech",
    "ludeon.rimworld.anomaly",
    "ludeon.rimworld.odyssey",
];

/// Lists keep the game's loading ID, including any Workshop suffix.
/// Aliases and tags use the logical package ID shared by installed copies.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModIdentity {
    pub package_id: String,
}

/// A user-defined display alias for a logical mod.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Alias {
    pub identity: ModIdentity,
    pub display_alias: String,
}

/// A user-defined shared tag.
///
/// Tags are global (shared across all mod lists). A tag may have an
/// optional color used for the left color bar on mod rows; tags without
/// a color do not contribute a segment to the bar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagDef {
    pub id: TagId,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// Binds a mod identity to an ordered list of tag ids.
///
/// The order of `tag_ids` determines the vertical segment order of the
/// left color bar.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModTagBinding {
    pub identity: ModIdentity,
    pub tag_ids: Vec<TagId>,
}

/// Shared user settings and their concurrency revision.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibrarySettings {
    pub revision: u32,
    pub aliases: Vec<Alias>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tag_defs: Vec<TagDef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub mod_tags: Vec<ModTagBinding>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagnostic_suppressions: Vec<DiagnosticSuppression>,
}

/// A child entry inside a group within a mod list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupChild {
    pub id: EntryId,
    #[serde(default = "default_active")]
    pub active: bool,
    pub identity: ModIdentity,
}

/// A single entry in a mod list: a mod, a group, or a separator.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ModListEntry {
    Mod {
        id: EntryId,
        #[serde(default = "default_active")]
        active: bool,
        identity: ModIdentity,
    },
    Group {
        id: EntryId,
        name: String,
        collapsed: bool,
        entries: Vec<GroupChild>,
    },
    Separator {
        id: EntryId,
        title: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        note: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        color: Option<String>,
    },
}

/// A user-managed mod list and its concurrency revision.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModList {
    pub revision: u32,
    pub id: ModListId,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    pub entries: Vec<ModListEntry>,
}

/// Summary of a mod list in the index.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModListSummary {
    pub id: ModListId,
    pub name: String,
}

/// Index of all mod lists in the library.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModListIndex {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current_mod_list_id: Option<ModListId>,
    pub mod_lists: Vec<ModListSummary>,
}

/// The full library snapshot: settings + index + current mod list.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub settings: LibrarySettings,
    pub mod_lists_index: ModListIndex,
    pub current_mod_list: ModList,
}

fn default_active() -> bool { true }

// ---------------------------------------------------------------------------
// Pure domain functions
// ---------------------------------------------------------------------------

/// Flattens mod list entries into a flat list of active package ids.
///
/// Group children are expanded inline; separators contribute nothing.
pub fn flatten_active_mods(entries: &[ModListEntry]) -> Vec<String> {
    let mut active = Vec::new();
    for entry in entries {
        match entry {
            ModListEntry::Mod {
                active: true,
                identity,
                ..
            } => {
                active.push(identity.package_id.clone());
            },
            ModListEntry::Group { entries, .. } => {
                active.extend(
                    entries
                        .iter()
                        .filter(|child| child.active)
                        .map(|child| child.identity.package_id.clone()),
                );
            },
            ModListEntry::Mod { active: false, .. } | ModListEntry::Separator { .. } => {},
        }
    }
    active
}

/// Assigns fresh identity to every entry and group child when copying or importing.
pub fn regenerate_entry_ids(entries: &mut [ModListEntry]) {
    for entry in entries {
        match entry {
            ModListEntry::Mod { id, .. } | ModListEntry::Separator { id, .. } => {
                *id = EntryId::new();
            },
            ModListEntry::Group { id, entries, .. } => {
                *id = EntryId::new();
                for child in entries {
                    child.id = EntryId::new();
                }
            },
        }
    }
}

/// Preserves game loading IDs and their order even for unavailable mods.
pub fn mod_list_from_active_mods(
    id: ModListId,
    name: impl Into<String>,
    active_mods: &[String],
) -> ModList {
    let entries = active_mods
        .iter()
        .map(|package_id| ModListEntry::Mod {
            id: EntryId::new(),
            active: true,
            identity: ModIdentity {
                package_id: package_id.clone(),
            },
        })
        .collect::<Vec<_>>();
    ModList {
        revision: 0,
        id,
        name: name.into(),
        note: None,
        entries,
    }
}

/// Selects installed official content in game order. If no official content
/// was discovered, start with Core alone.
pub fn mod_list_from_official_content(
    id: ModListId,
    name: impl Into<String>,
    catalog: Option<&ModCatalog>,
) -> ModList {
    let mut official_ids = std::iter::once(CORE_PACKAGE_ID)
        .chain(RIMWORLD_DLC_PACKAGE_IDS.iter().copied())
        .filter(|package_id| {
            catalog.is_some_and(|c| c.contains(&crate::domain::PackageId::new(package_id)))
        })
        .map(str::to_owned)
        .collect::<Vec<_>>();
    if official_ids.is_empty() {
        official_ids.push(CORE_PACKAGE_ID.to_owned());
    }
    mod_list_from_active_mods(id, name, &official_ids)
}

/// Canonical package key for matching aliases and tag bindings.
pub fn identity_key(identity: &ModIdentity) -> String {
    crate::domain::PackageId::new(&identity.package_id).to_string()
}

/// Merges imported library settings aliases into local ones.
///
/// Local aliases whose identity matches an imported one are replaced by the
/// imported version; all other local aliases are kept.
pub fn merge_library_settings_aliases(
    local: LibrarySettings,
    imported: LibrarySettings,
) -> LibrarySettings {
    let imported_keys: std::collections::HashSet<String> = imported
        .aliases
        .iter()
        .map(|a| identity_key(&a.identity))
        .collect();
    let aliases = local
        .aliases
        .into_iter()
        .filter(|a| !imported_keys.contains(&identity_key(&a.identity)))
        .chain(imported.aliases)
        .collect();
    LibrarySettings {
        revision: local.revision,
        aliases,
        tag_defs: local.tag_defs,
        mod_tags: local.mod_tags,
        diagnostic_suppressions: local.diagnostic_suppressions,
    }
}

/// Merges imported library settings into local ones.
///
/// - `aliases`: imported replaces local with same identity key; others kept.
/// - `tag_defs`: imported replaces local with same id; others kept.
/// - `mod_tags`: imported replaces local with same identity key; others kept.
pub fn merge_library_settings(
    local: LibrarySettings,
    imported: LibrarySettings,
) -> LibrarySettings {
    let imported_alias_keys: std::collections::HashSet<String> = imported
        .aliases
        .iter()
        .map(|a| identity_key(&a.identity))
        .collect();
    let aliases = local
        .aliases
        .into_iter()
        .filter(|a| !imported_alias_keys.contains(&identity_key(&a.identity)))
        .chain(imported.aliases)
        .collect();

    let imported_tag_ids: std::collections::HashSet<TagId> =
        imported.tag_defs.iter().map(|t| t.id).collect();
    let tag_defs = local
        .tag_defs
        .into_iter()
        .filter(|t| !imported_tag_ids.contains(&t.id))
        .chain(imported.tag_defs)
        .collect();

    let imported_mod_tag_keys: std::collections::HashSet<String> = imported
        .mod_tags
        .iter()
        .map(|m| identity_key(&m.identity))
        .collect();
    let mod_tags = local
        .mod_tags
        .into_iter()
        .filter(|m| !imported_mod_tag_keys.contains(&identity_key(&m.identity)))
        .chain(imported.mod_tags)
        .collect();

    let imported_suppression_keys: std::collections::HashSet<_> = imported
        .diagnostic_suppressions
        .iter()
        .map(|suppression| suppression.key.clone())
        .collect();
    let diagnostic_suppressions = local
        .diagnostic_suppressions
        .into_iter()
        .filter(|suppression| !imported_suppression_keys.contains(&suppression.key))
        .chain(imported.diagnostic_suppressions)
        .collect();
    LibrarySettings {
        revision: local.revision,
        aliases,
        tag_defs,
        mod_tags,
        diagnostic_suppressions,
    }
}

#[cfg(test)]
mod tests;

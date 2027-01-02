//! A portable entry references a game load ID, including any literal `_steam`
//! suffix. Neither the local catalog nor an installation path resolves it here.

use rimr_core::{EntryId, GroupChild, ModList, ModListEntry, ModListId};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    ExportedRimrFile, RimrFileKind, RimrFileSerializer, decode, encode, history, identity,
    invalid_import,
};
use crate::{AppResult, validation::validate_mod_list};

const KIND: RimrFileKind = RimrFileKind::ModList;
const VERSION: u32 = 4;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModListFile {
    pub kind: RimrFileKind,
    pub format_version: u32,
    pub exported_at: String,
    pub game_version: Option<String>,
    pub mod_list: ModList,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Document<T> {
    exported_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    game_version: Option<String>,
    mod_list: T,
}

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct List {
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<String>,
    entries: Vec<Entry>,
}

#[derive(Serialize, Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    deny_unknown_fields
)]
enum Entry {
    Mod {
        load_id: String,
        active: bool,
    },
    Group {
        name: String,
        collapsed: bool,
        entries: Vec<Child>,
    },
    Separator {
        title: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        note: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        color: Option<String>,
    },
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Child {
    load_id: String,
    active: bool,
}

impl RimrFileSerializer<'_> {
    /// # Errors
    /// Returns a validation or serialization error if the list cannot be exported.
    pub fn export_mod_list(
        &self,
        mod_list: &ModList,
        game_version: Option<String>,
    ) -> AppResult<ExportedRimrFile<ModListFile>> {
        validate_mod_list(mod_list)?;
        let document = Document {
            exported_at: self.clock.now_rfc3339(),
            game_version,
            mod_list: List {
                name: mod_list.name.clone(),
                note: mod_list.note.clone(),
                entries: mod_list.entries.iter().map(Entry::from).collect(),
            },
        };
        let json = encode(KIND, VERSION, &document)?;
        let file = ModListFile {
            kind: KIND,
            format_version: VERSION,
            exported_at: document.exported_at,
            game_version: document.game_version,
            mod_list: mod_list.clone(),
        };
        Ok(ExportedRimrFile { file, json })
    }

    /// # Errors
    /// Rejects unsupported files, invalid entries and duplicate historical IDs.
    pub fn import_mod_list(&self, bytes: &[u8]) -> AppResult<ModListFile> {
        let (version, value) = decode(bytes, KIND, VERSION)?;
        let document: Document<Value> = serde_json::from_value(value)?;
        let mod_list = match version {
            1 | 2 => history::mod_list(document.mod_list)?,
            3 => serde_json::from_value(document.mod_list)?,
            _ => serde_json::from_value::<List>(document.mod_list)?.into(),
        };
        validate_mod_list(&mod_list).map_err(invalid_import)?;
        Ok(ModListFile {
            kind: KIND,
            format_version: VERSION,
            exported_at: document.exported_at,
            game_version: document.game_version,
            mod_list,
        })
    }
}

impl From<&ModListEntry> for Entry {
    fn from(entry: &ModListEntry) -> Self {
        match entry {
            ModListEntry::Mod {
                active, identity, ..
            } => Self::Mod {
                active: *active,
                load_id: identity.package_id.clone(),
            },
            ModListEntry::Group {
                name,
                collapsed,
                entries,
                ..
            } => Self::Group {
                name: name.clone(),
                collapsed: *collapsed,
                entries: entries
                    .iter()
                    .map(|child| Child {
                        active: child.active,
                        load_id: child.identity.package_id.clone(),
                    })
                    .collect(),
            },
            ModListEntry::Separator {
                title, note, color, ..
            } => Self::Separator {
                title: title.clone(),
                note: note.clone(),
                color: color.clone(),
            },
        }
    }
}

impl From<List> for ModList {
    fn from(list: List) -> Self {
        Self {
            id: ModListId::new(),
            revision: 0,
            name: list.name,
            note: list.note,
            entries: list.entries.into_iter().map(ModListEntry::from).collect(),
        }
    }
}

impl From<Entry> for ModListEntry {
    fn from(entry: Entry) -> Self {
        let id = EntryId::new();
        match entry {
            Entry::Mod { active, load_id } => Self::Mod {
                id,
                active,
                identity: identity(load_id),
            },
            Entry::Group {
                name,
                collapsed,
                entries,
            } => Self::Group {
                id,
                name,
                collapsed,
                entries: entries
                    .into_iter()
                    .map(|child| GroupChild {
                        id: EntryId::new(),
                        active: child.active,
                        identity: identity(child.load_id),
                    })
                    .collect(),
            },
            Entry::Separator { title, note, color } => Self::Separator {
                id,
                title,
                note,
                color,
            },
        }
    }
}

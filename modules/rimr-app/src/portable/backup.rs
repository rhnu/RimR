//! Game load order backups. Reading a backup never writes the game configuration.

use rimr_core::{ActiveModList, ModsConfig};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{ExportedRimrFile, RimrFileKind, RimrFileSerializer, decode, encode, invalid};
use crate::AppResult;

const KIND: RimrFileKind = RimrFileKind::GameConfigBackup;
const VERSION: u32 = 4;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GameConfigBackupFile {
    pub kind: RimrFileKind,
    pub format_version: u32,
    pub backup_at: String,
    pub game_version: String,
    pub active_mods: Vec<String>,
    pub known_expansions: Vec<String>,
    pub note: Option<String>,
    pub tags: Vec<String>,
    pub groups: Vec<Value>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DocumentV4 {
    backup_at: String,
    game_version: String,
    config: GameOrder,
    #[serde(skip_serializing_if = "Option::is_none")]
    note: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct GameOrder {
    active_mods: Vec<String>,
    known_expansions: Vec<String>,
}

impl RimrFileSerializer<'_> {
    /// # Errors
    /// Returns a validation or serialization error if the backup cannot be exported.
    pub fn export_game_config_backup(
        &self,
        list: &ActiveModList,
        config: &ModsConfig,
        note: Option<String>,
    ) -> AppResult<ExportedRimrFile<GameConfigBackupFile>> {
        let backup = DocumentV4 {
            backup_at: self.clock.now_rfc3339(),
            game_version: config.version.to_string(),
            config: GameOrder {
                active_mods: list.iter().map(ToString::to_string).collect(),
                known_expansions: config
                    .known_expansions
                    .iter()
                    .map(ToString::to_string)
                    .collect(),
            },
            note,
        };
        let json = encode(KIND, VERSION, &backup)?;
        let file = GameConfigBackupFile::from(backup);
        file.validate()?;
        Ok(ExportedRimrFile { file, json })
    }

    /// # Errors
    /// Rejects unsupported files, invalid backup data and missing fields.
    pub fn import_game_config_backup(&self, bytes: &[u8]) -> AppResult<GameConfigBackupFile> {
        let (version, value) = decode(bytes, KIND, VERSION)?;
        let file = match version {
            1 if value.get("kind").is_none() => {
                let old: OriginalBackup = serde_json::from_value(value)?;
                GameConfigBackupFile {
                    kind: KIND,
                    format_version: VERSION,
                    backup_at: old.backup_at,
                    game_version: old.game_version,
                    active_mods: old.active_mods,
                    known_expansions: old.known_expansions,
                    note: old.rimr_meta.note,
                    tags: old.rimr_meta.tags,
                    groups: old.rimr_meta.groups,
                }
            },
            1..=3 => {
                let old: FlatBackup = serde_json::from_value(value)?;
                GameConfigBackupFile {
                    kind: KIND,
                    format_version: VERSION,
                    backup_at: old.backup_at,
                    game_version: old.game_version,
                    active_mods: old.active_mods,
                    known_expansions: old.known_expansions,
                    note: old.metadata.note,
                    tags: old.metadata.tags,
                    groups: old.metadata.groups,
                }
            },
            _ => serde_json::from_value::<DocumentV4>(value)?.into(),
        };
        file.validate()?;
        Ok(file)
    }
}

impl From<DocumentV4> for GameConfigBackupFile {
    fn from(backup: DocumentV4) -> Self {
        Self {
            kind: KIND,
            format_version: VERSION,
            backup_at: backup.backup_at,
            game_version: backup.game_version,
            active_mods: backup.config.active_mods,
            known_expansions: backup.config.known_expansions,
            note: backup.note,
            tags: Vec::new(),
            groups: Vec::new(),
        }
    }
}

impl GameConfigBackupFile {
    fn validate(&self) -> AppResult<()> {
        if self.game_version.trim().is_empty()
            || self
                .active_mods
                .iter()
                .chain(&self.known_expansions)
                .any(|id| id.trim().is_empty())
        {
            return Err(invalid(
                "backup contains an empty game version or package ID",
            ));
        }
        Ok(())
    }
}

#[derive(Deserialize)]
struct OriginalBackup {
    backup_at: String,
    game_version: String,
    active_mods: Vec<String>,
    known_expansions: Vec<String>,
    #[serde(default)]
    rimr_meta: Metadata,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FlatBackup {
    backup_at: String,
    game_version: String,
    active_mods: Vec<String>,
    known_expansions: Vec<String>,
    #[serde(flatten)]
    metadata: Metadata,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Metadata {
    note: Option<String>,
    tags: Vec<String>,
    groups: Vec<Value>,
}

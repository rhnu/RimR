//! Exchange shared settings by logical package ID and stable tag keys.

use std::collections::BTreeMap;

use rimr_core::{
    Alias, DiagnosticCode, DiagnosticSuppression, LibrarySettings, ModTagBinding, TagDef, TagId,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    ExportedRimrFile, RimrFileKind, RimrFileSerializer, decode, encode, history, identity,
    invalid_import,
};
use crate::{AppResult, validation::validate_settings};

const KIND: RimrFileKind = RimrFileKind::LibrarySettings;
const VERSION: u32 = 4;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LibrarySettingsFile {
    pub kind: RimrFileKind,
    pub format_version: u32,
    pub exported_at: String,
    pub settings: LibrarySettings,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Document<T> {
    exported_at: String,
    settings: T,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Settings {
    aliases: Vec<PackageAlias>,
    tags: Vec<Tag>,
    mod_tags: Vec<PackageTags>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    diagnostic_suppressions: Vec<Suppression>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PackageAlias {
    package_id: String,
    display_alias: String,
}

// The same tag keeps its merge identity across repeated imports and renames.
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Tag {
    key: TagId,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    color: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct PackageTags {
    package_id: String,
    tag_keys: Vec<TagId>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Suppression {
    key: String,
    code: DiagnosticCode,
    params: BTreeMap<String, String>,
    related_packages: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    game_version: Option<String>,
}

impl RimrFileSerializer<'_> {
    /// # Errors
    /// Returns a validation or serialization error if settings cannot be exported.
    pub fn export_library_settings(
        &self,
        settings: &LibrarySettings,
    ) -> AppResult<ExportedRimrFile<LibrarySettingsFile>> {
        validate_settings(settings)?;
        let document = Document {
            exported_at: self.clock.now_rfc3339(),
            settings: Settings::from(settings),
        };
        let json = encode(KIND, VERSION, &document)?;
        let file = LibrarySettingsFile {
            kind: KIND,
            format_version: VERSION,
            exported_at: document.exported_at,
            settings: document.settings.into(),
        };
        Ok(ExportedRimrFile { file, json })
    }

    /// # Errors
    /// Rejects unsupported documents, invalid references and corrupt suppression keys.
    pub fn import_library_settings(&self, bytes: &[u8]) -> AppResult<LibrarySettingsFile> {
        let (version, value) = decode(bytes, KIND, VERSION)?;
        let document: Document<Value> = serde_json::from_value(value)?;
        let settings = match version {
            1 | 2 => history::settings(document.settings)?,
            3 => serde_json::from_value(document.settings)?,
            _ => serde_json::from_value::<Settings>(document.settings)?.into(),
        };
        validate_settings(&settings).map_err(invalid_import)?;
        Ok(LibrarySettingsFile {
            kind: KIND,
            format_version: VERSION,
            exported_at: document.exported_at,
            settings,
        })
    }
}

impl From<&LibrarySettings> for Settings {
    fn from(settings: &LibrarySettings) -> Self {
        Self {
            aliases: settings
                .aliases
                .iter()
                .map(|alias| PackageAlias {
                    package_id: alias.identity.package_id.clone(),
                    display_alias: alias.display_alias.clone(),
                })
                .collect(),
            tags: settings
                .tag_defs
                .iter()
                .map(|tag| Tag {
                    key: tag.id,
                    name: tag.name.clone(),
                    color: tag.color.clone(),
                })
                .collect(),
            mod_tags: settings
                .mod_tags
                .iter()
                .map(|binding| PackageTags {
                    package_id: binding.identity.package_id.clone(),
                    tag_keys: binding.tag_ids.clone(),
                })
                .collect(),
            // A source-bound key embeds installation paths. Removing its sources
            // would also widen its meaning, so that decision stays on this host.
            diagnostic_suppressions: settings
                .diagnostic_suppressions
                .iter()
                .filter(|rule| rule.source_keys.is_empty())
                .map(Suppression::from)
                .collect(),
        }
    }
}

impl From<&DiagnosticSuppression> for Suppression {
    fn from(rule: &DiagnosticSuppression) -> Self {
        // Paths and raw I/O errors may occur in historical parameters. Only the
        // display parameters for package relationships and versions travel.
        let params = rule
            .params
            .iter()
            .filter(|(key, _)| {
                matches!(
                    key.as_str(),
                    "packageId"
                        | "dependencyPackageId"
                        | "alternativePackageIds"
                        | "incompatiblePackageId"
                        | "targetPackageId"
                        | "gameVersion"
                        | "supportedVersions"
                        | "rule"
                        | "cycle"
                )
            })
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect();
        Self {
            key: rule.key.clone(),
            code: rule.code,
            params,
            related_packages: rule.related_packages.clone(),
            game_version: rule.game_version.clone(),
        }
    }
}

impl From<Settings> for LibrarySettings {
    fn from(settings: Settings) -> Self {
        Self {
            revision: 0,
            aliases: settings
                .aliases
                .into_iter()
                .map(|alias| Alias {
                    identity: identity(alias.package_id),
                    display_alias: alias.display_alias,
                })
                .collect(),
            tag_defs: settings
                .tags
                .into_iter()
                .map(|tag| TagDef {
                    id: tag.key,
                    name: tag.name,
                    color: tag.color,
                })
                .collect(),
            mod_tags: settings
                .mod_tags
                .into_iter()
                .map(|binding| ModTagBinding {
                    identity: identity(binding.package_id),
                    tag_ids: binding.tag_keys,
                })
                .collect(),
            diagnostic_suppressions: settings
                .diagnostic_suppressions
                .into_iter()
                .map(|rule| DiagnosticSuppression {
                    key: rule.key,
                    code: rule.code,
                    params: rule.params,
                    related_packages: rule.related_packages,
                    source_keys: Vec::new(),
                    game_version: rule.game_version,
                })
                .collect(),
        }
    }
}

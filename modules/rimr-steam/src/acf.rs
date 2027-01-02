use std::{
    collections::HashMap,
    num::NonZeroU32,
    path::{Path, PathBuf},
};

use serde::Deserialize;
use thiserror::Error;

use crate::WorkshopFileId;

const ACF_NAME: &str = "appworkshop_294100.acf";

#[derive(Debug, Error)]
pub enum AcfError {
    #[error("failed to parse ACF/VDF")]
    Parse(#[source] Box<keyvalues_serde::Error>),
    #[error("expected a RimWorld AppWorkshop manifest")]
    WrongManifest,
    #[error("duplicate Workshop file ID {0} in one ACF section")]
    DuplicateId(u64),
}

#[derive(Debug, Default)]
pub struct WorkshopManifest {
    items: HashMap<u64, WorkshopItem>,
}

impl WorkshopManifest {
    pub fn installed(&self, id: u64) -> Option<&WorkshopInstallation> {
        self.items.get(&id)?.installed.as_ref()
    }

    pub fn into_items(self) -> impl ExactSizeIterator<Item = (u64, WorkshopItem)> {
        self.items.into_iter()
    }
}

#[derive(Debug, Default)]
pub struct WorkshopItem {
    pub installed: Option<WorkshopInstallation>,
    pub details: Option<WorkshopItemDetails>,
}

#[derive(Debug)]
pub struct WorkshopInstallation {
    pub manifest: Option<String>,
    pub updated_at_ms: Option<u64>,
}

#[derive(Debug, Default)]
pub struct WorkshopItemDetails {
    pub manifest: Option<String>,
    pub updated_at_ms: Option<u64>,
    pub touched_at_ms: Option<u64>,
    pub latest_manifest: Option<String>,
    pub latest_updated_at_ms: Option<u64>,
}

#[derive(Deserialize)]
struct AppWorkshopAcf {
    appid: Option<u32>,
    #[serde(rename = "WorkshopItemsInstalled", default)]
    items_installed: HashMap<String, WorkshopItemInstalledRaw>,
    #[serde(rename = "WorkshopItemDetails", default)]
    item_details: HashMap<String, WorkshopItemDetailsRaw>,
}

#[derive(Deserialize)]
struct WorkshopItemInstalledRaw {
    timeupdated: Option<String>,
    manifest: Option<String>,
}

#[derive(Deserialize)]
struct WorkshopItemDetailsRaw {
    manifest: Option<String>,
    timeupdated: Option<String>,
    timetouched: Option<String>,
    latest_manifest: Option<String>,
    latest_timeupdated: Option<String>,
}

fn timestamp_ms(value: Option<&str>) -> Option<u64> {
    // Steam's RTime32 is a count of seconds, with zero meaning unknown.
    let seconds = value?.parse::<NonZeroU32>().ok()?;
    Some(u64::from(seconds.get()) * 1000)
}

fn manifest_id(value: Option<String>) -> Option<String> {
    value.filter(|id| !id.is_empty() && id != "0")
}

/// Parses the installed and known Workshop items from a Steam ACF document.
///
/// # Errors
///
/// Returns an error for invalid VDF, a different manifest, or ambiguous file IDs.
pub fn parse_appworkshop_acf(content: &str) -> Result<WorkshopManifest, AcfError> {
    let (acf, key): (AppWorkshopAcf, _) = keyvalues_serde::from_str_with_key(content)
        .map_err(|error| AcfError::Parse(Box::new(error)))?;
    if key != "AppWorkshop" || acf.appid.is_some_and(|id| id != crate::RIMWORLD_APP_ID) {
        return Err(AcfError::WrongManifest);
    }

    let mut items = HashMap::with_capacity(acf.items_installed.len().max(acf.item_details.len()));
    for (key, raw) in acf.items_installed {
        let Some(id) = WorkshopFileId::new(key) else {
            continue;
        };
        let item = WorkshopItem {
            installed: Some(WorkshopInstallation {
                manifest: manifest_id(raw.manifest),
                updated_at_ms: timestamp_ms(raw.timeupdated.as_deref()),
            }),
            details: None,
        };
        if items.insert(id.numeric(), item).is_some() {
            return Err(AcfError::DuplicateId(id.numeric()));
        }
    }

    for (key, raw) in acf.item_details {
        let Some(id) = WorkshopFileId::new(key) else {
            continue;
        };
        let item = items.entry(id.numeric()).or_default();
        if item.details.is_some() {
            return Err(AcfError::DuplicateId(id.numeric()));
        }
        item.details = Some(WorkshopItemDetails {
            manifest: manifest_id(raw.manifest),
            updated_at_ms: timestamp_ms(raw.timeupdated.as_deref()),
            touched_at_ms: timestamp_ms(raw.timetouched.as_deref()),
            latest_manifest: manifest_id(raw.latest_manifest),
            latest_updated_at_ms: timestamp_ms(raw.latest_timeupdated.as_deref()),
        });
    }

    Ok(WorkshopManifest { items })
}

pub fn appworkshop_acf_path(library_path: &Path) -> PathBuf {
    library_path
        .join("steamapps")
        .join("workshop")
        .join(ACF_NAME)
}

/// Resolves the ACF next to the configured Workshop content tree, never a different library.
pub fn appworkshop_acf_from_mods_dir(mods_dir: &Path) -> Option<PathBuf> {
    let content = mods_dir.parent()?;
    let workshop = content.parent()?;
    if mods_dir.file_name()? != "294100"
        || !content.file_name()?.eq_ignore_ascii_case("content")
        || !workshop.file_name()?.eq_ignore_ascii_case("workshop")
    {
        return None;
    }
    Some(workshop.join(ACF_NAME))
}

#[cfg(test)]
mod tests;

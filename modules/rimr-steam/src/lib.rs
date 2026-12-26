mod acf;
mod native;
use std::{num::NonZeroU64, path::Path};

pub use acf::*;
#[cfg(all(windows, target_env = "msvc"))]
pub use native::STEAM_LIBRARY_ENV;
pub use native::{NativeEvent, NativeOutcome, NativeRequest};

pub const RIMWORLD_APP_ID: u32 = 294_100;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkshopFileId {
    text: String,
    number: NonZeroU64,
}

impl WorkshopFileId {
    pub fn new(value: impl Into<String>) -> Option<Self> {
        let text = value.into();
        if !text.bytes().all(|ch| ch.is_ascii_digit()) {
            return None;
        }
        let number = text.parse().ok()?;
        Some(Self { text, number })
    }

    pub fn as_str(&self) -> &str { &self.text }

    pub fn numeric(&self) -> u64 { self.number.get() }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkshopLinks {
    file_id: WorkshopFileId,
}

impl WorkshopLinks {
    pub fn new(file_id: WorkshopFileId) -> Self { Self { file_id } }

    pub fn steam_client_url(&self) -> String {
        format!("steam://url/CommunityFilePage/{}", self.file_id.as_str())
    }

    pub fn web_url(&self) -> String {
        format!(
            "https://steamcommunity.com/sharedfiles/filedetails/?id={}",
            self.file_id.as_str()
        )
    }
}

pub fn workshop_file_id_from_mod_path(path: impl AsRef<Path>) -> Option<WorkshopFileId> {
    let file_name = path.as_ref().file_name()?.to_string_lossy().into_owned();
    WorkshopFileId::new(file_name)
}

#[cfg(test)]
mod tests;

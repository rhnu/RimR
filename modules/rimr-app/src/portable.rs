//! Exchange files. Only the codecs know their versions and wire types.

use rimr_core::ModIdentity;
use serde::Serialize;
use serde_json::Value;

use crate::{
    error::{AppError, AppErrorCode, AppResult, RimrFileParseError},
    ports::Clock,
};

mod backup;
mod history;
mod lists;
mod settings;

pub use backup::GameConfigBackupFile;
pub use lists::ModListFile;
pub use settings::LibrarySettingsFile;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RimrFileKind {
    GameConfigBackup,
    ModList,
    LibrarySettings,
}

impl RimrFileKind {
    fn name(self) -> &'static str {
        match self {
            Self::GameConfigBackup => "gameConfigBackup",
            Self::ModList => "modList",
            Self::LibrarySettings => "librarySettings",
        }
    }
}

/// The normalized application result and the actual exchange document.
#[derive(Debug, Clone)]
pub struct ExportedRimrFile<T> {
    pub file: T,
    pub json: String,
}

pub struct RimrFileSerializer<'a> {
    clock: &'a dyn Clock,
}

impl<'a> RimrFileSerializer<'a> {
    pub fn new(clock: &'a dyn Clock) -> Self { Self { clock } }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Envelope<'a, T> {
    kind: &'static str,
    format_version: u32,
    #[serde(flatten)]
    document: &'a T,
}

fn encode(kind: RimrFileKind, format_version: u32, document: &impl Serialize) -> AppResult<String> {
    Ok(serde_json::to_string_pretty(&Envelope {
        kind: kind.name(),
        format_version,
        document,
    })?)
}

/// Select a decoder before interpreting the payload. A corrupt current document
/// must never be retried with a more permissive historical decoder.
fn decode(bytes: &[u8], expected: RimrFileKind, latest: u32) -> AppResult<(u32, Value)> {
    let value: Value = serde_json::from_slice(bytes)?;
    let version = value
        .get("formatVersion")
        .or_else(|| {
            value.get("format_version").filter(|version| {
                expected == RimrFileKind::GameConfigBackup && version.as_u64() == Some(1)
            })
        })
        .ok_or_else(|| file_error(RimrFileParseError::MissingField("formatVersion")))?;
    let version: u32 = serde_json::from_value(version.clone())?;
    if !(1..=latest).contains(&version) {
        return Err(file_error(RimrFileParseError::UnsupportedFormatVersion {
            kind: expected.name(),
            expected: latest,
            found: version,
        }));
    }
    let legacy_backup =
        version == 1 && expected == RimrFileKind::GameConfigBackup && value.get("kind").is_none();
    if !legacy_backup {
        let kind = value
            .get("kind")
            .and_then(Value::as_str)
            .ok_or_else(|| file_error(RimrFileParseError::MissingField("kind")))?;
        if kind != expected.name() {
            return Err(file_error(RimrFileParseError::InvalidKind(
                kind.to_string(),
            )));
        }
    }
    Ok((version, value))
}

fn file_error(source: RimrFileParseError) -> AppError {
    AppError::new(AppErrorCode::BackupInvalid, "portable document is invalid").with_source(source)
}

fn invalid(message: &'static str) -> AppError {
    AppError::new(AppErrorCode::BackupInvalid, message)
}

/// Invalid input from a file does not put the user's own library into recovery.
fn invalid_import(source: AppError) -> AppError {
    invalid("portable document failed validation").with_source(source)
}

/// Exchange files carry the game load ID or logical package ID without a host installation.
fn identity(package_id: String) -> ModIdentity { ModIdentity { package_id } }

#[cfg(test)]
mod tests;

//! Find existing `Verse.ModSettings` files for a specific installation folder.
use std::{
    io::ErrorKind,
    path::{Path, PathBuf},
};

use super::{
    AppState,
    mods::{catalog_source, session_catalog},
    required_path,
};
use crate::{AppError, AppErrorCode, AppResult};

impl AppState {
    /// Lists regular XML files attributable to the selected catalog source.
    ///
    /// # Errors
    /// Returns an error for an unknown source, missing configuration, or unreadable directory.
    pub async fn mod_settings_files(&self, source_key: &str) -> AppResult<Vec<PathBuf>> {
        let (directory, names) = {
            let state = self.read_state()?;
            let catalog = session_catalog(&state)?;
            let selected = catalog_source(catalog, source_key)?;
            let folder = folder_name(selected.source_key.as_str()).ok_or_else(|| {
                AppError::new(AppErrorCode::PathInvalid, "mod source has no folder name")
                    .with_source_key(source_key)
            })?;
            let folders = catalog.iter_sources().filter_map(|entry| {
                Some((
                    folder_name(entry.source_key.as_str())?,
                    entry.package_id.as_str(),
                ))
            });
            let data = required_path(state.config.paths.game_data_dir.clone(), "gameDataDir")?;
            (
                data.join("Config"),
                SettingsNames::new(folder, selected.package_id.as_str(), folders),
            )
        };
        let mut entries = match tokio::fs::read_dir(&directory).await {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(vec![]),
            Err(error) => return Err(AppError::io(AppErrorCode::SourceIo, directory, error)),
        };
        let mut files = Vec::new();
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &directory, error))?
        {
            if !entry
                .file_name()
                .to_str()
                .is_some_and(|name| names.matches(name))
            {
                continue;
            }
            match entry.file_type().await {
                Ok(kind) if kind.is_file() => files.push(entry.path()),
                Ok(_) => {},
                Err(error) if error.kind() == ErrorKind::NotFound => {},
                Err(error) => {
                    return Err(AppError::io(AppErrorCode::SourceIo, entry.path(), error));
                },
            }
        }
        files.sort_unstable();
        tracing::debug!(source_key, count = files.len(), "found mod settings files");
        Ok(files)
    }
}

fn folder_name(source: &str) -> Option<&str> { Path::new(source).file_name()?.to_str() }

struct SettingsNames {
    prefix: String,
    overlapping: Vec<String>,
}

impl SettingsNames {
    fn new<'a>(
        folder: &str,
        package: &str,
        installed: impl Iterator<Item = (&'a str, &'a str)>,
    ) -> Self {
        let prefix = settings_prefix(folder);
        // Copies of the same package can share a filename prefix. Other
        // packages may collide after sanitization, and both fields allow underscores.
        let overlapping = installed
            .filter_map(|(other, other_package)| {
                let other = settings_prefix(other);
                (other != prefix || other_package != package).then_some(other)
            })
            .filter(|other| other.starts_with(&prefix) || prefix.starts_with(other))
            .collect();
        Self {
            prefix,
            overlapping,
        }
    }

    fn matches(&self, name: &str) -> bool {
        let name = comparison_name(name);
        let Some(stem) = name.strip_suffix(".xml") else {
            return false;
        };
        let has_handle = |prefix: &str| {
            stem.strip_prefix(prefix)
                .is_some_and(|handle| !handle.is_empty() && !handle.contains(invalid_filename_char))
        };
        has_handle(&self.prefix) && !self.overlapping.iter().any(|other| has_handle(other))
    }
}

fn comparison_name(name: &str) -> std::borrow::Cow<'_, str> {
    if cfg!(windows) {
        name.to_lowercase().into()
    } else {
        name.into()
    }
}

// Verse.GenText.SanitizeFilename joins runs of invalid characters with one
// underscore. Include both delimiters so punctuation at either end is handled.
fn settings_prefix(folder: &str) -> String {
    let prefix = format!("Mod_{folder}_");
    comparison_name(&prefix)
        .split(invalid_filename_char)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("_")
}

fn invalid_filename_char(ch: char) -> bool {
    "/\\{}<>:*|!@#$%^&?".contains(ch) || ch == '\0' || (cfg!(windows) && (ch < ' ' || ch == '"'))
}

#[cfg(test)]
mod tests;

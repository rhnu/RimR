use std::{
    fs::{self, DirEntry, Metadata},
    io,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use super::{LocalInventory, unix_millis};
use crate::{AppError, AppErrorCode, AppResult};

pub(crate) fn directory_modified_at_ms(path: &Path) -> Option<u64> {
    unix_millis(directory_modified(path).ok()?)
}

fn directory_modified(path: &Path) -> AppResult<SystemTime> {
    let metadata = fs::symlink_metadata(path)
        .map_err(|source| AppError::io(AppErrorCode::SourceIo, path, source))?;
    if !metadata.is_dir() || is_link(&metadata) {
        return Err(
            AppError::new(AppErrorCode::SourceIo, "expected a non-link mod directory")
                .with_path(path.to_owned()),
        );
    }
    metadata
        .modified()
        .map_err(|source| AppError::io(AppErrorCode::SourceIo, path, source))
}

pub(crate) fn local_inventory(path: &Path) -> AppResult<LocalInventory> {
    let directory_modified = directory_modified(path)?;
    let mut files = FileInventory::default();
    let size_bytes = directory_size(path, Some(&mut files))?;
    Ok(LocalInventory {
        directory_modified,
        size_bytes,
        modified_at_ms: files.latest.and_then(unix_millis),
        fingerprint: files.fingerprint(),
    })
}

pub(super) fn folder_size_best_effort(path: &Path, metadata: &Metadata) -> AppResult<u64> {
    if is_link(metadata) {
        return Ok(0);
    }
    if metadata.is_dir() {
        return directory_size(path, None);
    }
    Ok(if metadata.is_file() {
        metadata.len()
    } else {
        0
    })
}

#[cfg(windows)]
fn is_link(metadata: &Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;

    use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;

    metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(not(windows))]
fn is_link(metadata: &Metadata) -> bool { metadata.is_symlink() }

// Only a size estimate may skip inaccessible entries. An inventory is all or nothing.
fn directory_size(root: &Path, mut inventory: Option<&mut FileInventory>) -> AppResult<u64> {
    let mut size = 0_u64;
    let mut pending = vec![root.to_owned()];
    while let Some(dir) = pending.pop() {
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(_) if inventory.is_none() => continue,
            Err(source) => return Err(AppError::io(AppErrorCode::SourceIo, dir, source)),
        };
        for entry in entries {
            let (entry, metadata) = match entry_metadata(&dir, entry) {
                Ok(pair) => pair,
                Err(_) if inventory.is_none() => continue,
                Err(error) => return Err(error),
            };
            if is_link(&metadata) {
                continue;
            }
            if metadata.is_dir() {
                pending.push(entry.path());
            } else if metadata.is_file() {
                size = size.checked_add(metadata.len()).ok_or_else(|| {
                    AppError::new(
                        AppErrorCode::SourceIo,
                        "mod folder size exceeds supported range",
                    )
                    .with_path(root.to_owned())
                })?;
                if let Some(files) = &mut inventory {
                    let path = entry.path();
                    let modified = metadata
                        .modified()
                        .map_err(|source| AppError::io(AppErrorCode::SourceIo, &path, source))?;
                    let relative = path
                        .strip_prefix(root)
                        .expect("entries descend from the scan root");
                    files.record(relative, metadata.len(), modified);
                }
            }
        }
    }
    Ok(size)
}

fn entry_metadata(dir: &Path, entry: io::Result<DirEntry>) -> AppResult<(DirEntry, Metadata)> {
    let entry = entry.map_err(|source| AppError::io(AppErrorCode::SourceIo, dir, source))?;
    // DirEntry::metadata does not follow links and reuses directory data on Windows.
    let metadata = entry
        .metadata()
        .map_err(|source| AppError::io(AppErrorCode::SourceIo, entry.path(), source))?;
    Ok((entry, metadata))
}

#[derive(Default)]
struct FileInventory {
    latest: Option<SystemTime>,
    digests: Vec<u64>,
}

impl FileInventory {
    fn record(&mut self, relative: &Path, size: u64, modified: SystemTime) {
        self.latest = self.latest.max(Some(modified));
        let (before_epoch, delta) = match modified.duration_since(UNIX_EPOCH) {
            Ok(delta) => (false, delta),
            Err(error) => (true, error.duration()),
        };
        // Fixed-width suffix, preserving both sub-millisecond and pre-epoch times.
        let bytes = path_bytes(relative)
            .chain(size.to_le_bytes())
            .chain([u8::from(before_epoch)])
            .chain(delta.as_nanos().to_le_bytes());
        self.digests.push(fnv1a(bytes));
    }

    fn fingerprint(mut self) -> String {
        // Directory enumeration order is unspecified. Sort only fixed-size digests, not paths.
        self.digests.sort_unstable();
        let digest = fnv1a(self.digests.into_iter().flat_map(u64::to_le_bytes));
        format!("{digest:016x}")
    }
}

#[cfg(windows)]
fn path_bytes(path: &Path) -> impl Iterator<Item = u8> {
    use std::os::windows::ffi::OsStrExt;
    path.as_os_str().encode_wide().flat_map(u16::to_le_bytes)
}

#[cfg(not(windows))]
fn path_bytes(path: &Path) -> impl Iterator<Item = u8> {
    path.as_os_str().as_encoded_bytes().iter().copied()
}

fn fnv1a(bytes: impl Iterator<Item = u8>) -> u64 {
    bytes.fold(0xCBF2_9CE4_8422_2325, |hash, byte| {
        (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01B3)
    })
}

#[cfg(test)]
mod tests;

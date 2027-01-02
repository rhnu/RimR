use std::{
    io::Cursor,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use base64::Engine;
use image::{DynamicImage, GenericImageView, ImageFormat, imageops::FilterType};

use crate::{
    dto::{ModFolderSizeDto, ModPreviewDto},
    error::{AppError, AppErrorCode, AppResult},
    fs_utils::resolve_path_case_insensitive,
};

mod inventory;
pub(crate) use inventory::{directory_modified_at_ms, local_inventory};

#[derive(Debug, Clone)]
pub struct CachedModPreview {
    fingerprint: ModPreviewFingerprint,
    dto: ModPreviewDto,
}

#[derive(Debug, Clone)]
pub struct LoadedModPreview {
    pub dto: ModPreviewDto,
    pub cache: CachedModPreview,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct ModPreviewFingerprint {
    mod_icon_path: Option<String>,
    preview_path: Option<String>,
    preview_modified_at_ms: Option<u64>,
    preview_size_bytes: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct CachedModFolderSize {
    directory_modified: Option<SystemTime>,
    dto: ModFolderSizeDto,
}

#[derive(Debug, Clone)]
pub struct LoadedModFolderSize {
    pub dto: ModFolderSizeDto,
    pub cache: CachedModFolderSize,
}

#[derive(Debug)]
pub(crate) struct LocalInventory {
    pub fingerprint: String,
    pub modified_at_ms: Option<u64>,
    pub size_bytes: u64,
    directory_modified: SystemTime,
}

impl LocalInventory {
    pub(crate) fn cached_folder_size(&self, source_key: String) -> CachedModFolderSize {
        CachedModFolderSize {
            directory_modified: Some(self.directory_modified),
            dto: ModFolderSizeDto {
                source_key,
                folder_size_bytes: self.size_bytes,
            },
        }
    }
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn load_mod_preview(
    source_key: String,
    mod_path: &Path,
    mod_icon_path: Option<String>,
    cached: Option<CachedModPreview>,
) -> AppResult<LoadedModPreview> {
    tracing::info!(%source_key, ?mod_path, cache_hit = cached.is_some(), "loading mod preview");
    ensure_readable_path(mod_path)?;
    let preview_path = find_preview_path(mod_path, mod_icon_path.as_deref());
    let preview_metadata = preview_path
        .as_ref()
        .and_then(|path| std::fs::metadata(path).ok());
    let fingerprint = ModPreviewFingerprint {
        mod_icon_path,
        preview_path: preview_path
            .as_ref()
            .map(|path| path.to_string_lossy().to_string()),
        preview_modified_at_ms: preview_metadata
            .as_ref()
            .and_then(|metadata| metadata.modified().ok())
            .and_then(unix_millis),
        preview_size_bytes: preview_metadata.as_ref().map(std::fs::Metadata::len),
    };

    if let Some(cached) = cached
        && cached.fingerprint == fingerprint
    {
        return Ok(LoadedModPreview {
            dto: cached.dto.clone(),
            cache: cached,
        });
    }

    let preview_data_url = preview_path.and_then(|path| {
        preview_data_url(&path)
            .inspect_err(|error| {
                tracing::debug!(%source_key, ?path, error = ?error, "could not load mod preview");
            })
            .ok()
            .flatten()
    });
    let dto = ModPreviewDto {
        source_key,
        preview_data_url,
    };
    tracing::info!(source_key = %dto.source_key, has_preview = dto.preview_data_url.is_some(), "mod preview loaded");
    let cache = CachedModPreview {
        fingerprint,
        dto: dto.clone(),
    };
    Ok(LoadedModPreview { dto, cache })
}

/// # Errors
/// Returns a source, parsing, validation, or state error if the operation cannot complete.
pub fn load_mod_folder_size(
    source_key: String,
    mod_path: &Path,
    cached: Option<CachedModFolderSize>,
) -> AppResult<LoadedModFolderSize> {
    tracing::info!(%source_key, ?mod_path, cache_hit = cached.is_some(), "loading mod folder size");
    let metadata = std::fs::symlink_metadata(mod_path)
        .map_err(|source| AppError::io(AppErrorCode::SourceIo, mod_path, source))?;
    let directory_modified = metadata.modified().ok();

    if let Some(cached) = cached
        && directory_modified.is_some()
        && cached.directory_modified == directory_modified
    {
        return Ok(LoadedModFolderSize {
            dto: cached.dto.clone(),
            cache: cached,
        });
    }

    let dto = ModFolderSizeDto {
        source_key,
        folder_size_bytes: inventory::folder_size_best_effort(mod_path, &metadata)?,
    };
    tracing::info!(source_key = %dto.source_key, folder_size_bytes = dto.folder_size_bytes, "mod folder size loaded");
    let cache = CachedModFolderSize {
        directory_modified,
        dto: dto.clone(),
    };
    Ok(LoadedModFolderSize { dto, cache })
}

fn ensure_readable_path(path: &Path) -> AppResult<std::fs::Metadata> {
    std::fs::metadata(path).map_err(|error| {
        AppError::new(AppErrorCode::SourceIo, "operation failed")
            .with_source(error)
            .with_path(path.to_path_buf())
    })
}

fn unix_millis(time: SystemTime) -> Option<u64> {
    u64::try_from(time.duration_since(UNIX_EPOCH).ok()?.as_millis()).ok()
}

fn find_preview_path(mod_path: &Path, mod_icon_path: Option<&str>) -> Option<PathBuf> {
    resolve_path_case_insensitive(mod_path, Path::new("About/Preview.png"))
        .or_else(|| mod_icon_path.and_then(|path| find_mod_icon_path(mod_path, path)))
}

const ICON_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "webp", "gif"];

fn find_mod_icon_path(mod_path: &Path, mod_icon_path: &str) -> Option<PathBuf> {
    let raw = PathBuf::from(mod_icon_path);
    if raw.is_absolute() {
        return resolve_absolute_icon_path(&raw);
    }
    if let Some(found) = resolve_path_case_insensitive(mod_path, &raw)
        && found.is_file()
    {
        return Some(found);
    }
    resolve_icon_with_extension_fallback(mod_path, &raw)
}

fn resolve_absolute_icon_path(raw: &Path) -> Option<PathBuf> {
    if raw.is_file() {
        return Some(raw.to_path_buf());
    }
    for extension in ICON_EXTENSIONS {
        let candidate = raw.with_extension(extension);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn resolve_icon_with_extension_fallback(mod_path: &Path, relative: &Path) -> Option<PathBuf> {
    let parent_rel = relative.parent().unwrap_or_else(|| Path::new(""));
    let parent = resolve_path_case_insensitive(mod_path, parent_rel)?;
    let stem = relative.file_stem()?.to_str()?;
    let entries = std::fs::read_dir(&parent).ok()?;
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        let Some(entry_stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if !entry_stem.eq_ignore_ascii_case(stem) {
            continue;
        }
        let Some(extension) = path.extension().and_then(|e| e.to_str()) else {
            continue;
        };
        if ICON_EXTENSIONS
            .iter()
            .any(|allowed| allowed.eq_ignore_ascii_case(extension))
            && path.is_file()
        {
            return Some(path);
        }
    }
    None
}

fn preview_data_url(path: &Path) -> AppResult<Option<String>> {
    const MAX_PREVIEW_BYTES: u64 = 8 * 1024 * 1024;
    let metadata = std::fs::metadata(path).map_err(|error| {
        AppError::new(AppErrorCode::SourceIo, "operation failed")
            .with_source(error)
            .with_path(path.to_path_buf())
    })?;
    if metadata.len() > MAX_PREVIEW_BYTES {
        return Ok(None);
    }
    let bytes = std::fs::read(path).map_err(|error| {
        AppError::new(AppErrorCode::SourceIo, "operation failed")
            .with_source(error)
            .with_path(path.to_path_buf())
    })?;
    encode_preview(bytes)
}

fn encode_preview(bytes: Vec<u8>) -> AppResult<Option<String>> {
    const MAX_ORIGINAL_FALLBACK_BYTES: usize = 256 * 1024;
    const MAX_DISPLAY_PREVIEW_EDGE: u32 = 512;

    // Workshop covers may use the conventional Preview.png name with a different image format.
    let Ok(format @ (ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP | ImageFormat::Gif)) =
        image::guess_format(&bytes)
    else {
        return Ok(None);
    };
    let (format, bytes) = match image::load_from_memory_with_format(&bytes, format) {
        // Resizing through DynamicImage would turn an animated GIF into a still image.
        Ok(image)
            if format != ImageFormat::Gif
                && needs_display_resize(&image, MAX_DISPLAY_PREVIEW_EDGE) =>
        {
            (
                ImageFormat::Png,
                resized_png_bytes(&image, MAX_DISPLAY_PREVIEW_EDGE)?,
            )
        },
        Ok(_) => (format, bytes),
        Err(error) if bytes.len() <= MAX_ORIGINAL_FALLBACK_BYTES => {
            tracing::debug!(?format, ?error, "using original bytes for mod preview");
            (format, bytes)
        },
        Err(error) => {
            return Err(
                AppError::new(AppErrorCode::SourceIo, "could not decode mod preview")
                    .with_source(error),
            );
        },
    };
    let mime = format.to_mime_type();
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(Some(format!("data:{mime};base64,{encoded}")))
}

fn needs_display_resize(image: &DynamicImage, max_edge: u32) -> bool {
    let (width, height) = image.dimensions();
    width > max_edge || height > max_edge
}

fn resized_png_bytes(image: &DynamicImage, max_edge: u32) -> AppResult<Vec<u8>> {
    let resized = image.resize(max_edge, max_edge, FilterType::Triangle);
    let mut bytes = Cursor::new(Vec::new());
    resized
        .write_to(&mut bytes, ImageFormat::Png)
        .map_err(|error| {
            AppError::new(AppErrorCode::SourceIo, "operation failed").with_source(error)
        })?;
    Ok(bytes.into_inner())
}

#[cfg(test)]
mod tests;

//! Installation of a concrete Workshop item as an independent local mod.
use std::{
    ffi::OsStr,
    fs,
    io::{self, Read},
    path::{Path, PathBuf},
};

use rimr_core::{PackageId, parse_about_xml};
use rimr_steam::WorkshopFileId;

use super::{
    AppState, invalidate_catalog, required_path,
    workshop::{invalid_workshop_source, workshop_file_id_in_root},
};
use crate::{
    AppError, AppErrorCode, AppResult,
    dto::{
        CopyWorkshopModToLocalRequest, CopyWorkshopModToLocalResultDto,
        CopyWorkshopModToLocalStatusDto as Status,
    },
};

mod filesystem;

use filesystem::{Directory, EntryKind, entry_kind, rename_directory_no_replace};

impl AppState {
    /// Copies the selected Workshop source without replacing existing local content.
    ///
    /// # Errors
    /// Returns an error if the source, configured paths, or file operations are invalid.
    pub async fn copy_workshop_mod_to_local(
        &self,
        request: CopyWorkshopModToLocalRequest,
    ) -> AppResult<CopyWorkshopModToLocalResultDto> {
        let _operation = self.operations.lock().await;
        let config = self.get_config()?;
        let workshop = required_path(config.paths.workshop_mods_dir, "workshopModsDir")?;
        let local = required_path(config.paths.local_mods_dir, "localModsDir")?;
        let path = Path::new(&request.source_key);
        let item = workshop_file_id_in_root(Some(&workshop), path)
            .ok_or_else(|| invalid_workshop_source(path).with_source_key(&request.source_key))?;

        let result = tokio::task::spawn_blocking(move || copy_mod(&workshop, &local, &item))
            .await
            .map_err(|error| {
                AppError::new(AppErrorCode::Internal, "local mod copy task failed")
                    .with_source(error)
            })?
            .map_err(|error| error.with_source_key(&request.source_key))?;

        if result.status == Status::Copied {
            invalidate_catalog(&mut *self.write_state()?);
        }
        tracing::info!(source_key = %request.source_key, status = ?result.status, path = %result.path, "local mod copy complete");
        Ok(result)
    }
}

fn copy_mod(
    workshop: &Path,
    local: &Path,
    item: &WorkshopFileId,
) -> AppResult<CopyWorkshopModToLocalResultDto> {
    let workshop = absolute_directory(workshop)?;
    let local_root = match fs::canonicalize(local) {
        Ok(path) => (path, false),
        Err(error) if error.kind() == io::ErrorKind::NotFound && !entry_exists(local)? => {
            let parent = local
                .parent()
                .filter(|parent| !parent.as_os_str().is_empty())
                .unwrap_or_else(|| Path::new("."));
            let name = local
                .file_name()
                .ok_or_else(|| invalid_path(local, "local mods directory has no name"))?;
            (absolute_directory(parent)?.join(name), true)
        },
        Err(error) => return Err(AppError::io(AppErrorCode::PathInvalid, local, error)),
    };
    let (local_root, create_local_root) = local_root;
    ensure_separate_roots(&workshop, &local_root)?;

    let source_root = open_directory(&workshop)?;
    let source_path = workshop.join(item.as_str());
    let source = open_child_directory(&source_root, &source_path)?;
    let folder_name = item.numeric().to_string();
    let destination = local_root.join(&folder_name);
    let display_destination = local.join(&folder_name);
    if entry_exists(&destination)? {
        return Ok(copy_result(Status::TargetExists, &display_destination));
    }
    let package = read_package_id(&source, &source_path)?.ok_or_else(|| {
        invalid_path(
            &source_path,
            "Workshop mod does not have a valid package ID",
        )
    })?;
    if create_local_root {
        match fs::create_dir(&local_root) {
            Ok(()) => {},
            Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {},
            Err(error) => return Err(AppError::io(AppErrorCode::SourceIo, &local_root, error)),
        }
    }
    let local_directory = open_directory(&local_root)?;
    if let Some(existing) = find_local_copy(&local_directory, &local_root, &package)? {
        return Ok(copy_result(
            Status::LocalPackageExists,
            &local.join(existing),
        ));
    }

    // Keep the mod one level below the staging parent so shallow scans cannot load it mid-copy.
    let staging = tempfile::Builder::new()
        .prefix(".rimr-local-copy-")
        .tempdir_in(&local_root)
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, &local_root, error))?;
    let staged_mod = staging.path().join("mod");
    let result = copy_and_publish(&source, &source_path, &package, &staged_mod, &destination);
    let staging_path = staging.path().to_path_buf();
    if let Err(error) = staging.close() {
        tracing::warn!(path = ?staging_path, ?error, "could not remove local copy staging directory");
    }
    result.map(|status| copy_result(status, &display_destination))
}

fn ensure_separate_roots(workshop: &Path, local: &Path) -> AppResult<()> {
    if workshop.starts_with(local) || local.starts_with(workshop) {
        return Err(invalid_path(
            local,
            "local and Workshop mod directories overlap",
        ));
    }
    Ok(())
}

fn copy_and_publish(
    source: &Directory,
    source_path: &Path,
    package: &PackageId,
    staged_mod: &Path,
    destination: &Path,
) -> AppResult<Status> {
    copy_directory(source, source_path, staged_mod)?;
    let staged = open_directory(staged_mod)?;
    if read_package_id(&staged, staged_mod)?.as_ref() != Some(package) {
        return Err(AppError::new(
            AppErrorCode::Conflict,
            "Workshop package ID changed during copying",
        )
        .with_path(source_path.to_path_buf()));
    }
    drop(staged);
    match rename_directory_no_replace(staged_mod, destination) {
        Ok(()) => Ok(Status::Copied),
        Err(error)
            if error.kind() == io::ErrorKind::AlreadyExists
                || fs::symlink_metadata(destination).is_ok() =>
        {
            Ok(Status::TargetExists)
        },
        Err(error) => Err(AppError::io(AppErrorCode::SourceIo, destination, error)),
    }
}

fn copy_directory(source: &Directory, source_path: &Path, destination: &Path) -> AppResult<()> {
    fs::create_dir(destination)
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, destination, error))?;
    for name in source
        .names()
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, source_path, error))?
    {
        let from = source_path.join(&name);
        let to = destination.join(&name);
        if source
            .child_kind(&name)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &from, error))?
            == Some(EntryKind::Other)
        {
            return Err(invalid_path(
                &from,
                "Workshop mod contains a link or a special file",
            ));
        }
        let mut file = source
            .open_child(&name)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &from, error))?;
        match entry_kind(&file)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &from, error))?
        {
            EntryKind::Directory => {
                copy_directory(&Directory::from_open_file(file, &from), &from, &to)?;
            },
            EntryKind::File => {
                let mut output = fs::File::create_new(&to)
                    .map_err(|error| AppError::io(AppErrorCode::SourceIo, &to, error))?;
                io::copy(&mut file, &mut output)
                    .map_err(|error| AppError::io(AppErrorCode::SourceIo, &to, error))?;
                let permissions = file
                    .metadata()
                    .map_err(|error| AppError::io(AppErrorCode::SourceIo, &from, error))?
                    .permissions();
                output
                    .set_permissions(permissions)
                    .map_err(|error| AppError::io(AppErrorCode::SourceIo, &to, error))?;
            },
            EntryKind::Other => {
                return Err(invalid_path(
                    &from,
                    "Workshop mod contains a link or a special file",
                ));
            },
        }
    }
    Ok(())
}

fn find_local_copy(
    directory: &Directory,
    path: &Path,
    package: &PackageId,
) -> AppResult<Option<std::ffi::OsString>> {
    for name in directory
        .names()
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, path, error))?
    {
        let candidate = path.join(&name);
        if directory
            .child_kind(&name)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &candidate, error))?
            != Some(EntryKind::Directory)
        {
            continue;
        }
        let Some(file) = directory
            .open_optional_child(&name)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &candidate, error))?
        else {
            continue;
        };
        if entry_kind(&file)
            .map_err(|error| AppError::io(AppErrorCode::SourceIo, &candidate, error))?
            == EntryKind::Directory
        {
            match read_package_id(&Directory::from_open_file(file, &candidate), &candidate) {
                Ok(Some(existing)) if existing == *package => return Ok(Some(name)),
                Ok(_) => {},
                Err(error) if error.code == AppErrorCode::PathInvalid => {
                    tracing::debug!(path = ?error.path, error = %error.report(), "invalid local mod metadata during copy");
                },
                Err(error) => return Err(error),
            }
        }
    }
    Ok(None)
}

fn read_package_id(directory: &Directory, mod_path: &Path) -> AppResult<Option<PackageId>> {
    let Some((about, about_path)) =
        find_metadata_entry(directory, mod_path, "About", EntryKind::Directory)?
    else {
        return Ok(None);
    };
    let about = Directory::from_open_file(about, &about_path);
    let Some((mut xml, xml_path)) =
        find_metadata_entry(&about, &about_path, "About.xml", EntryKind::File)?
    else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    xml.read_to_end(&mut bytes)
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, &xml_path, error))?;
    let parsed = parse_about_xml(&bytes)
        .map_err(|error| invalid_path(&xml_path, "About.xml is invalid").with_source(error))?;
    Ok(parsed
        .package_id
        .map(|id| PackageId::new(&id))
        .filter(|id| !id.is_sentinel()))
}

fn find_metadata_entry(
    directory: &Directory,
    path: &Path,
    expected_name: &str,
    expected_kind: EntryKind,
) -> AppResult<Option<(fs::File, PathBuf)>> {
    let names = directory
        .names()
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, path, error))?;
    let Some(name) = names
        .into_iter()
        .find(|name| name.eq_ignore_ascii_case(expected_name))
    else {
        return Ok(None);
    };
    let path = path.join(&name);
    if directory
        .child_kind(&name)
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, &path, error))?
        != Some(expected_kind)
    {
        return Ok(None);
    }
    let Some(file) = directory
        .open_optional_child(&name)
        .map_err(|error| AppError::io(AppErrorCode::SourceIo, &path, error))?
    else {
        return Ok(None);
    };
    let kind =
        entry_kind(&file).map_err(|error| AppError::io(AppErrorCode::SourceIo, &path, error))?;
    Ok((kind == expected_kind).then_some((file, path)))
}

fn entry_exists(path: &Path) -> AppResult<bool> {
    match fs::symlink_metadata(path) {
        Ok(_) => Ok(true),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(AppError::io(AppErrorCode::SourceIo, path, error)),
    }
}

fn absolute_directory(path: &Path) -> AppResult<PathBuf> {
    fs::canonicalize(path).map_err(|error| AppError::io(AppErrorCode::PathInvalid, path, error))
}

fn open_directory(path: &Path) -> AppResult<Directory> {
    Directory::open(path).map_err(|error| AppError::io(AppErrorCode::PathInvalid, path, error))
}

fn open_child_directory(parent: &Directory, path: &Path) -> AppResult<Directory> {
    let name = path.file_name().unwrap_or_else(|| OsStr::new(""));
    let file = parent
        .open_child(name)
        .map_err(|error| AppError::io(AppErrorCode::PathInvalid, path, error))?;
    if entry_kind(&file).map_err(|error| AppError::io(AppErrorCode::SourceIo, path, error))?
        != EntryKind::Directory
    {
        return Err(invalid_path(path, "Workshop item must be a real directory"));
    }
    Ok(Directory::from_open_file(file, path))
}

fn invalid_path(path: &Path, message: &str) -> AppError {
    AppError::new(AppErrorCode::PathInvalid, message).with_path(path.to_path_buf())
}

fn copy_result(status: Status, path: &Path) -> CopyWorkshopModToLocalResultDto {
    CopyWorkshopModToLocalResultDto {
        status,
        path: path.to_string_lossy().into_owned(),
    }
}

#[cfg(test)]
mod tests;

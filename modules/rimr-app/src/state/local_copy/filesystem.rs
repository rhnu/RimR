use std::{
    ffi::{OsStr, OsString},
    fs::File,
    io,
    path::Path,
};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum EntryKind {
    File,
    Directory,
    Other,
}

/// Holds directories open while copying so child opens reject links and stay in the selected tree.
pub(super) struct Directory {
    #[cfg(unix)]
    file: File,
    #[cfg(windows)]
    _guard: File,
    #[cfg(windows)]
    path: std::path::PathBuf,
}

impl Directory {
    pub(super) fn open(path: &Path) -> io::Result<Self> {
        #[cfg(unix)]
        let file = open_at(rustix::fs::CWD, path)?;
        #[cfg(windows)]
        let file = open_without_following(path)?;
        if entry_kind(&file)? != EntryKind::Directory {
            return Err(io::Error::new(
                io::ErrorKind::NotADirectory,
                "expected a real directory",
            ));
        }
        Ok(Self::from_open_file(file, path))
    }

    pub(super) fn from_open_file(file: File, path: &Path) -> Self {
        #[cfg(unix)]
        {
            let _ = path;
            Self { file }
        }
        #[cfg(windows)]
        Self {
            _guard: file,
            path: path.to_path_buf(),
        }
    }

    pub(super) fn open_child(&self, name: &OsStr) -> io::Result<File> {
        #[cfg(unix)]
        return open_at(&self.file, Path::new(name));
        #[cfg(windows)]
        open_without_following(&self.path.join(name))
    }

    pub(super) fn open_optional_child(&self, name: &OsStr) -> io::Result<Option<File>> {
        match self.open_child(name) {
            Ok(file) => Ok(Some(file)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            #[cfg(unix)]
            Err(error) if error.raw_os_error() == Some(rustix::io::Errno::LOOP.raw_os_error()) => {
                Ok(None)
            },
            Err(error) => Err(error),
        }
    }

    pub(super) fn child_kind(&self, name: &OsStr) -> io::Result<Option<EntryKind>> {
        #[cfg(unix)]
        let kind = {
            use rustix::fs::{AtFlags, FileType, statat};

            statat(&self.file, Path::new(name), AtFlags::SYMLINK_NOFOLLOW)
                .map(|stat| match FileType::from_raw_mode(stat.st_mode) {
                    FileType::Directory => EntryKind::Directory,
                    FileType::RegularFile => EntryKind::File,
                    _ => EntryKind::Other,
                })
                .map_err(io::Error::from)
        };
        #[cfg(windows)]
        let kind = std::fs::symlink_metadata(self.path.join(name))
            .map(|metadata| metadata_kind(&metadata));
        match kind {
            Ok(kind) => Ok(Some(kind)),
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error),
        }
    }

    pub(super) fn names(&self) -> io::Result<Vec<OsString>> {
        #[cfg(unix)]
        {
            use std::os::unix::ffi::OsStrExt;

            let mut names = Vec::new();
            for entry in rustix::fs::Dir::read_from(&self.file)? {
                let entry = entry?;
                let name = entry.file_name().to_bytes();
                if !matches!(name, b"." | b"..") {
                    names.push(OsStr::from_bytes(name).to_os_string());
                }
            }
            Ok(names)
        }
        #[cfg(windows)]
        std::fs::read_dir(&self.path)?
            .map(|entry| entry.map(|entry| entry.file_name()))
            .collect()
    }
}

pub(super) fn entry_kind(file: &File) -> io::Result<EntryKind> {
    file.metadata().map(|metadata| metadata_kind(&metadata))
}

fn metadata_kind(metadata: &std::fs::Metadata) -> EntryKind {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;

        use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;

        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return EntryKind::Other;
        }
    }
    if metadata.is_dir() {
        EntryKind::Directory
    } else if metadata.is_file() {
        EntryKind::File
    } else {
        EntryKind::Other
    }
}

#[cfg(unix)]
fn open_at(parent: impl std::os::fd::AsFd, path: &Path) -> io::Result<File> {
    use rustix::fs::{Mode, OFlags, openat};

    // NONBLOCK lets callers identify and reject FIFOs without waiting for a writer.
    let flags = OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK | OFlags::CLOEXEC;
    Ok(File::from(openat(parent, path, flags, Mode::empty())?))
}

#[cfg(windows)]
fn open_without_following(path: &Path) -> io::Result<File> {
    use std::{fs::OpenOptions, os::windows::fs::OpenOptionsExt};

    use windows_sys::Win32::Storage::FileSystem::{
        FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, FILE_SHARE_READ, FILE_SHARE_WRITE,
    };

    // Holding every parent handle without FILE_SHARE_DELETE stops ancestors being moved while opening a child.
    OpenOptions::new()
        .read(true)
        .share_mode(FILE_SHARE_READ | FILE_SHARE_WRITE)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT)
        .open(path)
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
pub(super) fn rename_directory_no_replace(from: &Path, to: &Path) -> io::Result<()> {
    use rustix::fs::{CWD, RenameFlags, renameat_with};

    Ok(renameat_with(CWD, from, CWD, to, RenameFlags::NOREPLACE)?)
}

#[cfg(windows)]
pub(super) fn rename_directory_no_replace(from: &Path, to: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;

    use windows_sys::Win32::Storage::FileSystem::MoveFileW;

    fn wide_path(path: &Path) -> io::Result<Vec<u16>> {
        let mut path = path.as_os_str().encode_wide().collect::<Vec<_>>();
        if path.contains(&0) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "path contains a nul character",
            ));
        }
        path.push(0);
        Ok(path)
    }

    let from = wide_path(from)?;
    let to = wide_path(to)?;
    // SAFETY: Both paths are NUL-terminated UTF-16 buffers kept alive through the call.
    if unsafe { MoveFileW(from.as_ptr(), to.as_ptr()) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
pub(super) fn rename_directory_no_replace(_from: &Path, _to: &Path) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "atomic directory copy is unavailable on this platform",
    ))
}

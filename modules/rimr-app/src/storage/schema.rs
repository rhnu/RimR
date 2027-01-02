//! A database may only be created or upgraded during startup or an explicit
//! directory change. An existing database always takes priority over JSON.
use std::path::Path;

use rusqlite::{Connection, MAIN_DB, OpenFlags, backup::NO_PROGRESS};
use rusqlite_migration::{M, Migrations};
use tempfile::NamedTempFile;

use super::{lists, settings, snapshot};
use crate::{
    AppError, AppErrorCode, AppResult,
    error::invalid,
    validation::{validate_mod_list, validate_settings},
};

const APPLICATION_ID: i64 = 0x5249_4D52;
const STEPS: &[M<'static>] =
    &[M::up(include_str!("migrations/0001_initial.sql")).foreign_key_check()];
const MIGRATIONS: Migrations<'static> = Migrations::from_slice(STEPS);

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum OpenMode {
    Existing,
    UpgradeJson,
    NewOrSelected,
}

pub(crate) fn prepare(dir: &Path, mode: OpenMode) -> AppResult<()> {
    let path = super::path(dir);
    let result = if exists(&path)? {
        upgrade(&path)
    } else {
        initialize(dir, &path, mode)
    };
    result.map_err(|mut error| {
        if error.path.is_none() {
            error.path = Some(path);
        }
        error
    })
}

fn exists(path: &Path) -> AppResult<bool> {
    path.try_exists()
        .map_err(|e| AppError::io(AppErrorCode::ConfigReadFailed, path, e))
}

fn connect(path: &Path) -> AppResult<Connection> {
    // Do not interpret a user-supplied path as a URI, or create a missing file.
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
    conn.pragma_update(None, "foreign_keys", true)?;
    Ok(conn)
}

fn version(conn: &Connection) -> AppResult<usize> {
    let app: i64 = conn.pragma_query_value(None, "application_id", |row| row.get(0))?;
    if app != APPLICATION_ID {
        return Err(invalid("not a RimR library database"));
    }
    let version: usize = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    if version == 0 || version > STEPS.len() {
        return Err(invalid(format!(
            "unsupported library database version {version}"
        )));
    }
    Ok(version)
}

pub(super) fn open_ready(path: &Path) -> AppResult<Connection> {
    let conn = connect(path)?;
    if version(&conn)? != STEPS.len() {
        return Err(invalid("library database requires an upgrade"));
    }
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> AppResult<()> {
    MIGRATIONS
        .to_latest(conn)
        .map_err(|e| invalid("library schema migration failed").with_source(e))?;
    Ok(())
}

fn upgrade(path: &Path) -> AppResult<()> {
    let mut conn = connect(path)?;
    let previous = version(&conn)?;
    if previous < STEPS.len() {
        let parent = path
            .parent()
            .ok_or_else(|| invalid("database path has no parent"))?;
        let backup = tempfile::Builder::new()
            .prefix(&format!("library-v{previous}-"))
            .suffix(".sqlite3")
            .tempfile_in(parent)
            .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, parent, e))?;
        conn.backup(MAIN_DB, backup.path(), NO_PROGRESS)?;
        let (_, backup_path) = backup
            .keep()
            .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, parent, e.error))?;
        tracing::info!(
            previous,
            ?backup_path,
            "saved database backup before upgrade"
        );
        migrate(&mut conn)?;
    }
    verify(&mut conn)
}

fn verify(conn: &mut Connection) -> AppResult<()> {
    let tx = conn.transaction()?;
    if version(&tx)? != STEPS.len() {
        return Err(invalid("incomplete library schema migration"));
    }
    let result: String = tx.query_row("PRAGMA quick_check", [], |r| r.get(0))?;
    if result != "ok" {
        return Err(invalid(format!("library integrity check failed: {result}")));
    }
    if tx.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(invalid("library has broken foreign key references"));
    }
    validate_settings(&settings::read(&tx)?)?;
    for item in lists::index(&tx)?.mod_lists {
        validate_mod_list(&lists::read(&tx, item.id)?)?;
    }
    tx.commit()?;
    Ok(())
}

fn initialize(dir: &Path, path: &Path, mode: OpenMode) -> AppResult<()> {
    if mode == OpenMode::Existing {
        return Err(invalid(
            "configured library database is missing; restore a backup",
        ));
    }
    let source = dir.join("current/library.json");
    let has_source = exists(&source)?;
    if !has_source {
        if mode == OpenMode::UpgradeJson {
            return Err(invalid("configured JSON library is missing").with_path(source));
        }
        // Recognize pre-snapshot data without attempting to decode or combine it.
        for name in ["mod-lists", "settings.json", "profiles", "global.json"] {
            if exists(&dir.join(name))? {
                return Err(
                    invalid("older library detected; upgrade it with RimR 0.5.4 first")
                        .with_path(dir.to_owned()),
                );
            }
        }
    }
    std::fs::create_dir_all(dir)
        .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, dir, e))?;
    let temporary = NamedTempFile::new_in(dir)
        .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, dir, e))?;
    {
        let mut conn = connect(temporary.path())?;
        migrate(&mut conn)?;
        if has_source {
            snapshot::import(&mut conn, &source).map_err(|error| error.with_path(source))?;
        }
        verify(&mut conn)?;
        conn.close().map_err(|(_, err)| AppError::from(err))?;
    }
    temporary
        .as_file()
        .sync_all()
        .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, path, e))?;
    temporary
        .persist_noclobber(path)
        .map_err(|e| AppError::io(AppErrorCode::ConfigWriteFailed, path, e.error))?;
    tracing::info!(?path, migrated = has_source, "library database ready");
    Ok(())
}

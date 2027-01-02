//! Machine-local observations live beside path configuration, never in a portable library.
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};

use super::{Batch, Change, ChangeKind, Record, SourceKind, Timing, now_ms};
use crate::{AppError, AppErrorCode, AppResult};

#[derive(Debug, Clone)]
pub(crate) struct History {
    path: PathBuf,
    pub started_at: u64,
    pub previous_start: Option<u64>,
}

fn failure(path: &Path, error: rusqlite::Error) -> AppError {
    AppError::new(
        AppErrorCode::SourceIo,
        "could not access local mod change history",
    )
    .with_path(path.to_path_buf())
    .with_source(error)
}

impl History {
    pub fn start(config: &Path) -> AppResult<Self> {
        let path = config.with_file_name("activity.sqlite3");
        let started_at = now_ms();
        let previous_start =
            register_start(&path, started_at).map_err(|error| failure(&path, error))?;
        Ok(Self {
            path,
            started_at,
            previous_start,
        })
    }

    pub fn reconcile(
        &self,
        batches: Vec<Batch>,
        observed_at: u64,
        game_start: Option<u64>,
    ) -> AppResult<Vec<Change>> {
        let save = || -> rusqlite::Result<_> {
            let mut db =
                Connection::open_with_flags(&self.path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
            db.pragma_update(None, "foreign_keys", true)?;
            let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
            let mut changes = Vec::new();
            for batch in batches {
                reconcile_root(
                    &tx,
                    batch,
                    observed_at,
                    game_start,
                    self.previous_start,
                    &mut changes,
                )?;
            }
            tx.commit()?;
            changes.sort_unstable_by(|a, b| {
                b.updated_at
                    .cmp(&a.updated_at)
                    .then_with(|| a.source_key.cmp(&b.source_key))
            });
            Ok(changes)
        };
        save().map_err(|error| failure(&self.path, error))
    }
}

fn register_start(path: &Path, started_at: u64) -> rusqlite::Result<Option<u64>> {
    let mut db = Connection::open(path)?;
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    tx.execute_batch(include_str!("history.sql"))?;
    let previous = tx
        .query_row("SELECT started_at FROM launches WHERE id=1", [], |row| {
            row.get(0)
        })
        .optional()?;
    tx.execute(
        "INSERT INTO launches VALUES (1, ?1)
         ON CONFLICT(id) DO UPDATE SET started_at=excluded.started_at",
        [started_at],
    )?;
    tx.commit()?;
    Ok(previous)
}

fn reconcile_root(
    db: &Connection,
    batch: Batch,
    at: u64,
    game_start: Option<u64>,
    previous_start: Option<u64>,
    changes: &mut Vec<Change>,
) -> rusqlite::Result<()> {
    let origin = match batch.kind {
        SourceKind::Local => "local",
        SourceKind::Workshop => "workshop",
        SourceKind::Expansion => unreachable!("official content is not tracked"),
    };
    let root = db
        .query_row(
            "SELECT id, observed_at FROM roots WHERE origin=?1 AND path=?2",
            params![origin, batch.root],
            |row| Ok((row.get::<_, i64>(0)?, row.get::<_, u64>(1)?)),
        )
        .optional()?;
    let (id, last_scan) = if let Some((id, last_scan)) = root {
        db.execute(
            "UPDATE roots SET observed_at=?2 WHERE id=?1",
            params![id, at],
        )?;
        (id, Some(last_scan))
    } else {
        db.execute(
            "INSERT INTO roots(origin,path,observed_at) VALUES (?1,?2,?3)",
            params![origin, batch.root, at],
        )?;
        (db.last_insert_rowid(), None)
    };
    let mut previous = read_records(db, id, last_scan)?;
    // A failed observation cannot advance the lower bound for this source.
    for key in batch.unavailable {
        if let Some(old) = previous.remove(&key) {
            db.execute(
                "UPDATE installations SET last_good_at=?3
                 WHERE root_id=?1 AND source_key=?2 AND last_good_at IS NULL",
                params![id, key, old.observed_at],
            )?;
        }
    }
    let mut save = db.prepare(
        "INSERT OR REPLACE INTO installations
         (root_id, source_key, package_id, name, version, updated_at, kind, lower_bound, detected_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
    )?;
    let mut publish = |key: String, row: Record, dirty: bool| -> rusqlite::Result<()> {
        let since_game = row.since(game_start);
        let since_rimr = row.since(previous_start);
        let visible = since_game != Timing::No || since_rimr != Timing::No;
        if !visible && row.kind == ChangeKind::Removed {
            db.execute(
                "DELETE FROM installations WHERE root_id=?1 AND source_key=?2",
                params![id, key],
            )?;
            return Ok(());
        }
        if dirty {
            save.execute(params![
                id,
                key,
                row.package_id,
                row.name,
                row.version,
                row.updated_at,
                row.kind.as_str(),
                row.lower,
                row.detected_at
            ])?;
        }
        if visible {
            changes.push(Change {
                source_key: key,
                source_kind: batch.kind,
                package_id: row.package_id,
                name: row.name,
                kind: row.kind,
                detected_at: row.detected_at,
                updated_at: row.updated_at,
                since_game,
                since_rimr,
            });
        }
        Ok(())
    };
    for (key, item) in batch.items {
        let old = previous.remove(&key);
        let dirty = old.as_ref().is_none_or(|old| {
            old.version.as_ref() != Some(&item.sample.version)
                || old.package_id != item.package_id
                || old.name != item.name
                || Some(old.observed_at) != last_scan
        });
        let row = Record::observe(old, item, last_scan, at);
        publish(key, row, dirty)?;
    }
    for (key, old) in previous {
        let dirty = old.version.is_some();
        publish(key, old.removed(at), dirty)?;
    }
    Ok(())
}

fn read_records(
    db: &Connection,
    id: i64,
    last_scan: Option<u64>,
) -> rusqlite::Result<HashMap<String, Record>> {
    let mut statement = db.prepare(
        "SELECT source_key, package_id, name, version, updated_at, kind, lower_bound,
                detected_at, COALESCE(last_good_at, ?2)
         FROM installations WHERE root_id=?1",
    )?;
    statement
        .query_map(params![id, last_scan], |row| {
            let kind = match row.get::<_, String>(5)?.as_str() {
                "baseline" => ChangeKind::Baseline,
                "added" => ChangeKind::Added,
                "updated" => ChangeKind::Updated,
                "removed" => ChangeKind::Removed,
                _ => return Err(rusqlite::Error::InvalidQuery),
            };
            Ok((
                row.get(0)?,
                Record {
                    package_id: row.get(1)?,
                    name: row.get(2)?,
                    version: row.get(3)?,
                    updated_at: row.get(4)?,
                    kind,
                    lower: row.get(6)?,
                    detected_at: row.get(7)?,
                    observed_at: row.get(8)?,
                },
            ))
        })?
        .collect()
}

impl ChangeKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Baseline => "baseline",
            Self::Added => "added",
            Self::Updated => "updated",
            Self::Removed => "removed",
        }
    }
}

//! Transaction boundary for an already prepared library. Schema changes are
//! restricted to bootstrap and never run while handling a business request.
use std::path::{Path, PathBuf};

use rimr_core::{
    Library, LibrarySettings, ModList, ModListId, ModListIndex, merge_library_settings,
};
use rusqlite::{Connection, TransactionBehavior};

use crate::{
    AppError, AppErrorCode, AppResult,
    services::next_revision,
    validation::{validate_mod_list, validate_settings},
};

mod lists;
mod schema;
mod settings;
mod snapshot;

pub(crate) use schema::{OpenMode, prepare};

pub(crate) fn path(dir: &Path) -> PathBuf { dir.join("library.sqlite3") }

pub(crate) struct LibraryStore {
    path: PathBuf,
}

impl LibraryStore {
    pub(crate) fn at(dir: &Path) -> Self { Self { path: path(dir) } }

    // The write lock precedes any revision comparison, including across processes.
    fn transaction<T>(
        &self,
        behavior: TransactionBehavior,
        run: impl FnOnce(&Connection) -> AppResult<T>,
    ) -> AppResult<T> {
        let execute = || {
            let mut conn = schema::open_ready(&self.path)?;
            let tx = conn.transaction_with_behavior(behavior)?;
            let result = run(&tx)?;
            tx.commit()?;
            Ok(result)
        };
        execute().map_err(|error: AppError| error.with_path(self.path.clone()))
    }

    pub(crate) fn load(&self, initial: impl FnOnce() -> AppResult<ModList>) -> AppResult<Library> {
        self.transaction(TransactionBehavior::Immediate, |conn| {
            let mut index = lists::index(conn)?;
            let current_mod_list = if let Some(id) = index.current_mod_list_id {
                lists::read(conn, id)?
            } else {
                let list = initial()?;
                validate_mod_list(&list)?;
                lists::insert(conn, &list)?;
                lists::select(conn, Some(list.id))?;
                index = lists::index(conn)?;
                list
            };
            Ok(Library {
                settings: settings::read(conn)?,
                mod_lists_index: index,
                current_mod_list,
            })
        })
    }

    pub(crate) fn create(&self, list: ModList) -> AppResult<ModList> {
        validate_mod_list(&list)?;
        self.transaction(TransactionBehavior::Immediate, |conn| {
            lists::insert(conn, &list)?;
            lists::select(conn, Some(list.id))?;
            Ok(list)
        })
    }

    pub(crate) fn save(&self, mut list: ModList) -> AppResult<ModList> {
        validate_mod_list(&list)?;
        self.transaction(TransactionBehavior::Immediate, |conn| {
            list.revision = next_revision(list.revision, lists::revision(conn, list.id)?)?;
            lists::update(conn, &list)?;
            Ok(list)
        })
    }

    pub(crate) fn remove(&self, id: ModListId) -> AppResult<ModListIndex> {
        self.transaction(TransactionBehavior::Immediate, |conn| {
            let index = lists::index(conn)?;
            if index.current_mod_list_id == Some(id) {
                let next = index
                    .mod_lists
                    .iter()
                    .find(|summary| summary.id != id)
                    .map(|summary| summary.id);
                lists::select(conn, next)?;
            }
            lists::delete(conn, id)?;
            lists::index(conn)
        })
    }

    pub(crate) fn select(&self, id: ModListId) -> AppResult<ModList> {
        self.transaction(TransactionBehavior::Immediate, |conn| {
            let list = lists::read(conn, id)?;
            lists::select(conn, Some(id))?;
            Ok(list)
        })
    }

    pub(crate) fn list(&self, id: Option<ModListId>) -> AppResult<ModList> {
        self.transaction(TransactionBehavior::Deferred, |conn| {
            let id = match id {
                Some(id) => id,
                None => lists::index(conn)?.current_mod_list_id.ok_or_else(|| {
                    AppError::new(AppErrorCode::StateMissing, "no mod list exists")
                })?,
            };
            lists::read(conn, id)
        })
    }

    pub(crate) fn settings(&self) -> AppResult<LibrarySettings> {
        self.transaction(TransactionBehavior::Deferred, settings::read)
    }

    pub(crate) fn save_settings(&self, next: LibrarySettings) -> AppResult<LibrarySettings> {
        self.change_settings(|_| next)
    }

    pub(crate) fn import_settings(&self, imported: LibrarySettings) -> AppResult<LibrarySettings> {
        self.change_settings(|current| merge_library_settings(current.clone(), imported))
    }

    fn change_settings(
        &self,
        build: impl FnOnce(&LibrarySettings) -> LibrarySettings,
    ) -> AppResult<LibrarySettings> {
        self.transaction(TransactionBehavior::Immediate, |conn| {
            let current = settings::read(conn)?;
            let mut next = build(&current);
            next.revision = next_revision(next.revision, current.revision)?;
            validate_settings(&next)?;
            settings::write_changes(conn, &current, &next)?;
            Ok(next)
        })
    }
}

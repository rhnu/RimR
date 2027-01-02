//! Ordered lists and their entries. The caller owns the transaction and revision check.

use rimr_core::{
    EntryId, GroupChild, ModIdentity, ModList, ModListEntry, ModListId, ModListIndex,
    ModListSummary,
};
use rusqlite::{Connection, OptionalExtension, params};

use crate::{AppError, AppErrorCode, AppResult, error::invalid};

fn missing() -> AppError { AppError::new(AppErrorCode::StateMissing, "mod list no longer exists") }

pub(super) fn index(conn: &Connection) -> AppResult<ModListIndex> {
    let selected: Option<String> = conn.query_row(
        "SELECT current_list_id FROM library_state WHERE singleton = 1",
        [],
        |row| row.get(0),
    )?;
    let current_mod_list_id = selected.as_deref().map(str::parse).transpose()?;
    let mut query = conn.prepare("SELECT id, name FROM mod_lists ORDER BY position")?;
    let mut rows = query.query([])?;
    let mut mod_lists = Vec::new();
    while let Some(row) = rows.next()? {
        mod_lists.push(ModListSummary {
            id: row.get::<_, String>(0)?.parse()?,
            name: row.get(1)?,
        });
    }
    if current_mod_list_id.map_or(!mod_lists.is_empty(), |id| {
        !mod_lists.iter().any(|list| list.id == id)
    }) {
        return Err(invalid("invalid current mod list reference"));
    }
    Ok(ModListIndex {
        current_mod_list_id,
        mod_lists,
    })
}

pub(super) fn read(conn: &Connection, id: ModListId) -> AppResult<ModList> {
    let mut list = conn
        .query_row(
            "SELECT name, note, revision FROM mod_lists WHERE id = ?1",
            [id.to_string()],
            |row| {
                Ok(ModList {
                    id,
                    name: row.get(0)?,
                    note: row.get(1)?,
                    revision: row.get(2)?,
                    entries: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(missing)?;
    list.entries = read_entries(conn, id)?;
    Ok(list)
}

fn read_entries(conn: &Connection, list_id: ModListId) -> AppResult<Vec<ModListEntry>> {
    // A group immediately precedes its children. Left joins keep malformed
    // entries visible so an incomplete list cannot silently replace the original.
    let mut query = conn.prepare(
        "SELECT e.id, e.parent_id, m.load_id, m.active, g.name, g.collapsed,
                s.title, s.note, s.color
         FROM list_entries AS e
         LEFT JOIN list_entries AS parent ON parent.id = e.parent_id
         LEFT JOIN mod_entries AS m ON m.entry_id = e.id
         LEFT JOIN list_groups AS g ON g.entry_id = e.id
         LEFT JOIN separators AS s ON s.entry_id = e.id
         WHERE e.list_id = ?1
         ORDER BY coalesce(parent.position, e.position), e.parent_id IS NOT NULL, e.position",
    )?;
    let mut rows = query.query([list_id.to_string()])?;
    let mut entries = Vec::new();
    while let Some(row) = rows.next()? {
        let id: EntryId = row.get::<_, String>("id")?.parse()?;
        let parent: Option<String> = row.get("parent_id")?;
        let load_id: Option<String> = row.get("load_id")?;
        let group: Option<String> = row.get("name")?;
        let title: Option<String> = row.get("title")?;
        match (parent, load_id, group, title) {
            (parent, Some(package_id), None, None) => {
                let identity = ModIdentity { package_id };
                let active = row.get("active")?;
                if let Some(parent) = parent {
                    let Some(ModListEntry::Group {
                        id: group_id,
                        entries: children,
                        ..
                    }) = entries.last_mut()
                    else {
                        return Err(invalid("child entry has no preceding group"));
                    };
                    if *group_id != parent.parse::<EntryId>()? {
                        return Err(invalid("child entry belongs to a different group"));
                    }
                    children.push(GroupChild {
                        id,
                        active,
                        identity,
                    });
                } else {
                    entries.push(ModListEntry::Mod {
                        id,
                        active,
                        identity,
                    });
                }
            },
            (None, None, Some(name), None) => entries.push(ModListEntry::Group {
                id,
                name,
                collapsed: row.get("collapsed")?,
                entries: Vec::new(),
            }),
            (None, None, None, Some(title)) => entries.push(ModListEntry::Separator {
                id,
                title,
                note: row.get("note")?,
                color: row.get("color")?,
            }),
            _ => return Err(invalid("invalid or incomplete mod list entry")),
        }
    }
    Ok(entries)
}

pub(super) fn insert(conn: &Connection, list: &ModList) -> AppResult<()> {
    conn.execute(
        "INSERT INTO mod_lists (id, name, note, revision, position)
         SELECT ?1, ?2, ?3, ?4, coalesce(max(position) + 1, 0) FROM mod_lists",
        params![list.id.to_string(), list.name, list.note, list.revision],
    )?;
    write_entries(conn, list)
}

pub(super) fn update(conn: &Connection, list: &ModList) -> AppResult<()> {
    let id = list.id.to_string();
    if conn.execute(
        "UPDATE mod_lists SET name = ?2, note = ?3, revision = ?4 WHERE id = ?1",
        params![id, list.name, list.note, list.revision],
    )? == 0
    {
        return Err(missing());
    }
    conn.execute("DELETE FROM list_entries WHERE list_id = ?1", [id])?;
    write_entries(conn, list)
}

fn write_entries(conn: &Connection, list: &ModList) -> AppResult<()> {
    let list_id = list.id.to_string();
    let mut entry = conn.prepare(
        "INSERT INTO list_entries (id, list_id, parent_id, position) VALUES (?1, ?2, ?3, ?4)",
    )?;
    let mut item =
        conn.prepare("INSERT INTO mod_entries (entry_id, load_id, active) VALUES (?1, ?2, ?3)")?;
    let mut group =
        conn.prepare("INSERT INTO list_groups (entry_id, name, collapsed) VALUES (?1, ?2, ?3)")?;
    let mut separator = conn
        .prepare("INSERT INTO separators (entry_id, title, note, color) VALUES (?1, ?2, ?3, ?4)")?;
    for (position, value) in list.entries.iter().enumerate() {
        let id = match value {
            ModListEntry::Mod { id, .. }
            | ModListEntry::Group { id, .. }
            | ModListEntry::Separator { id, .. } => id.to_string(),
        };
        entry.execute(params![id, list_id, rusqlite::types::Null, position])?;
        match value {
            ModListEntry::Mod {
                active, identity, ..
            } => {
                item.execute(params![id, identity.package_id, active])?;
            },
            ModListEntry::Group {
                name,
                collapsed,
                entries,
                ..
            } => {
                group.execute(params![id, name, collapsed])?;
                for (child_position, child) in entries.iter().enumerate() {
                    let child_id = child.id.to_string();
                    entry.execute(params![child_id, list_id, id, child_position])?;
                    item.execute(params![child_id, child.identity.package_id, child.active])?;
                }
            },
            ModListEntry::Separator {
                title, note, color, ..
            } => {
                separator.execute(params![id, title, note, color])?;
            },
        }
    }
    Ok(())
}

pub(super) fn select(conn: &Connection, id: Option<ModListId>) -> AppResult<()> {
    if conn.execute(
        "UPDATE library_state SET current_list_id = ?1 WHERE singleton = 1",
        [id.map(|value| value.to_string())],
    )? == 0
    {
        return Err(invalid("missing library state"));
    }
    Ok(())
}

pub(super) fn delete(conn: &Connection, id: ModListId) -> AppResult<()> {
    if conn.execute("DELETE FROM mod_lists WHERE id = ?1", [id.to_string()])? == 0 {
        return Err(missing());
    }
    Ok(())
}

pub(super) fn revision(conn: &Connection, id: ModListId) -> AppResult<u32> {
    conn.query_row(
        "SELECT revision FROM mod_lists WHERE id=?1",
        [id.to_string()],
        |row| row.get(0),
    )
    .optional()?
    .ok_or_else(missing)
}

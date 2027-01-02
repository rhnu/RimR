//! Shared settings are read and reconciled inside the caller's library transaction.

use rimr_core::{Alias, LibrarySettings, ModIdentity, ModTagBinding, TagDef, identity_key};
use rusqlite::{Connection, Row, params};

use crate::{AppResult, error::invalid};

mod suppressions;

pub(super) fn read(conn: &Connection) -> AppResult<LibrarySettings> {
    let revision = conn.query_row(
        "SELECT revision FROM settings_state WHERE singleton = 1",
        [],
        |r| r.get(0),
    )?;
    let aliases = read_ordered(
        conn,
        "SELECT position, package_id, original_package_id, display_alias
         FROM aliases ORDER BY position",
        |row| {
            Ok(Alias {
                identity: logical_identity(row)?,
                display_alias: row.get(3)?,
            })
        },
    )?;
    let tag_defs = read_ordered(
        conn,
        "SELECT position, id, name, color FROM tags ORDER BY position",
        |row| {
            Ok(TagDef {
                id: row.get::<_, String>(1)?.parse()?,
                name: row.get(2)?,
                color: row.get(3)?,
            })
        },
    )?;
    let mut mod_tags = read_ordered(
        conn,
        "SELECT position, package_id, original_package_id FROM tag_bindings ORDER BY position",
        |row| {
            Ok(ModTagBinding {
                identity: logical_identity(row)?,
                tag_ids: Vec::new(),
            })
        },
    )?;
    let mut stmt = conn.prepare(
        "SELECT b.position, a.tag_id, a.position
         FROM tag_assignments a LEFT JOIN tag_bindings b USING (package_id)
         ORDER BY b.position, a.position",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let binding = mod_tags
            .get_mut(row.get::<_, usize>(0)?)
            .ok_or_else(|| invalid("tag assignment has no binding"))?;
        if binding.tag_ids.len() != row.get::<_, usize>(2)? {
            return Err(invalid("tag assignment positions are not contiguous"));
        }
        binding.tag_ids.push(row.get::<_, String>(1)?.parse()?);
    }
    Ok(LibrarySettings {
        revision,
        aliases,
        tag_defs,
        mod_tags,
        diagnostic_suppressions: suppressions::read(conn)?,
    })
}

fn logical_identity(row: &Row<'_>) -> AppResult<ModIdentity> {
    let key: String = row.get(1)?;
    let original: Option<String> = row.get(2)?;
    let identity = ModIdentity {
        package_id: original.unwrap_or_else(|| key.clone()),
    };
    if identity_key(&identity) != key {
        return Err(invalid(
            "settings package ID does not match its canonical key",
        ));
    }
    Ok(identity)
}

/// Positions are dense so joined rows can refer to their parent by position.
fn read_ordered<T>(
    conn: &Connection,
    sql: &str,
    decode: impl Fn(&Row<'_>) -> AppResult<T>,
) -> AppResult<Vec<T>> {
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query([])?;
    let mut values = Vec::new();
    while let Some(row) = rows.next()? {
        if row.get::<_, usize>(0)? != values.len() {
            return Err(invalid("settings positions are not contiguous"));
        }
        values.push(decode(row)?);
    }
    Ok(values)
}

/// The caller supplies the validated logical identities and checks the revision.
pub(super) fn write_changes(
    conn: &Connection,
    current: &LibrarySettings,
    settings: &LibrarySettings,
) -> AppResult<()> {
    let mut add_package =
        conn.prepare("INSERT OR IGNORE INTO packages (package_id) VALUES (?1)")?;
    let mut add_alias = conn.prepare(
        "INSERT INTO aliases (position, package_id, original_package_id, display_alias)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    reconcile(
        conn,
        &current.aliases,
        &settings.aliases,
        "DELETE FROM aliases WHERE position = ?1",
        |position, alias| {
            let key = identity_key(&alias.identity);
            let original = &alias.identity.package_id;
            add_package.execute([&key])?;
            add_alias.execute(params![
                position,
                key,
                (original != &key).then_some(original),
                alias.display_alias,
            ])?;
            Ok(())
        },
    )?;
    let mut add_tag =
        conn.prepare("INSERT INTO tags (position, id, name, color) VALUES (?1, ?2, ?3, ?4)")?;
    reconcile(
        conn,
        &current.tag_defs,
        &settings.tag_defs,
        "DELETE FROM tags WHERE position = ?1",
        |position, tag| {
            add_tag.execute(params![position, tag.id.to_string(), tag.name, tag.color])?;
            Ok(())
        },
    )?;
    let mut add_binding = conn.prepare(
        "INSERT INTO tag_bindings (position, package_id, original_package_id) VALUES (?1, ?2, ?3)",
    )?;
    let mut add_assignment = conn.prepare(
        "INSERT INTO tag_assignments (package_id, position, tag_id) VALUES (?1, ?2, ?3)",
    )?;
    reconcile(
        conn,
        &current.mod_tags,
        &settings.mod_tags,
        "DELETE FROM tag_bindings WHERE position = ?1",
        |position, binding| {
            let key = identity_key(&binding.identity);
            let original = &binding.identity.package_id;
            add_package.execute([&key])?;
            add_binding.execute(params![
                position,
                key,
                (original != &key).then_some(original)
            ])?;
            for (index, id) in binding.tag_ids.iter().enumerate() {
                add_assignment.execute(params![key, index, id.to_string()])?;
            }
            Ok(())
        },
    )?;
    if current.aliases != settings.aliases || current.mod_tags != settings.mod_tags {
        conn.execute("DELETE FROM packages WHERE NOT EXISTS
            (SELECT 1 FROM aliases WHERE aliases.package_id=packages.package_id)
            AND NOT EXISTS (SELECT 1 FROM tag_bindings WHERE tag_bindings.package_id=packages.package_id)", [])?;
    }
    suppressions::write(
        conn,
        &current.diagnostic_suppressions,
        &settings.diagnostic_suppressions,
    )?;
    conn.execute(
        "UPDATE settings_state SET revision = ?1 WHERE singleton = 1",
        [settings.revision],
    )?;
    Ok(())
}

/// Free changed positions first so a swap cannot temporarily violate a unique
/// constraint. References to tag definitions are checked at transaction commit.
fn reconcile<T: PartialEq>(
    conn: &Connection,
    current: &[T],
    next: &[T],
    delete_sql: &str,
    mut insert: impl FnMut(usize, &T) -> AppResult<()>,
) -> AppResult<()> {
    let mut delete = conn.prepare(delete_sql)?;
    for (position, value) in current.iter().enumerate() {
        if next.get(position) != Some(value) {
            delete.execute([position])?;
        }
    }
    for (position, value) in next.iter().enumerate() {
        if current.get(position) != Some(value) {
            insert(position, value)?;
        }
    }
    Ok(())
}

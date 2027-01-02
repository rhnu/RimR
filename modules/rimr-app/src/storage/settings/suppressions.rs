//! Persist each suppression once, including its subjects and dormant display parameters.

use std::collections::BTreeMap;

use rimr_core::{DiagnosticCode, DiagnosticSuppression};
use rusqlite::{Connection, params};
use serde::{
    Deserialize,
    de::value::{Error as ValueError, StrDeserializer},
};

use crate::{AppResult, error::invalid};

pub(super) fn read(conn: &Connection) -> AppResult<Vec<DiagnosticSuppression>> {
    let mut rules = super::read_ordered(
        conn,
        "SELECT position, key, code, game_version FROM diagnostic_suppressions ORDER BY position",
        |row| {
            let code: String = row.get(2)?;
            let code = DiagnosticCode::deserialize(StrDeserializer::<ValueError>::new(&code))
                .map_err(|error| invalid("unknown diagnostic code").with_source(error))?;
            Ok(DiagnosticSuppression {
                key: row.get(1)?,
                code,
                game_version: row.get(3)?,
                params: BTreeMap::new(),
                related_packages: Vec::new(),
                source_keys: Vec::new(),
            })
        },
    )?;
    read_components(
        conn,
        &mut rules,
        "SELECT s.position, p.name, p.value FROM suppression_params p
         LEFT JOIN diagnostic_suppressions s ON s.id = p.suppression_id",
        |rule, row| {
            rule.params.insert(row.get(1)?, row.get(2)?);
            Ok(())
        },
    )?;
    read_components(
        conn,
        &mut rules,
        "SELECT s.position, p.package_id FROM suppression_packages p
         LEFT JOIN diagnostic_suppressions s ON s.id = p.suppression_id
         ORDER BY s.position, p.package_id",
        |rule, row| {
            rule.related_packages.push(row.get(1)?);
            Ok(())
        },
    )?;
    read_components(
        conn,
        &mut rules,
        "SELECT s.position, p.source_key FROM suppression_sources p
         LEFT JOIN diagnostic_suppressions s ON s.id = p.suppression_id
         ORDER BY s.position, p.source_key",
        |rule, row| {
            rule.source_keys.push(row.get(1)?);
            Ok(())
        },
    )?;
    Ok(rules)
}

fn read_components(
    conn: &Connection,
    rules: &mut [DiagnosticSuppression],
    sql: &str,
    add: impl Fn(&mut DiagnosticSuppression, &rusqlite::Row<'_>) -> rusqlite::Result<()>,
) -> AppResult<()> {
    let mut stmt = conn.prepare(sql)?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let rule = rules
            .get_mut(row.get::<_, usize>(0)?)
            .ok_or_else(|| invalid("diagnostic component has no suppression"))?;
        add(rule, row)?;
    }
    Ok(())
}

pub(super) fn write(
    conn: &Connection,
    current: &[DiagnosticSuppression],
    next: &[DiagnosticSuppression],
) -> AppResult<()> {
    let mut add_rule = conn.prepare(
        "INSERT INTO diagnostic_suppressions (position, key, code, game_version)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    let mut add_param = conn.prepare(
        "INSERT INTO suppression_params (suppression_id, name, value) VALUES (?1, ?2, ?3)",
    )?;
    let mut add_package = conn
        .prepare("INSERT INTO suppression_packages (suppression_id, package_id) VALUES (?1, ?2)")?;
    let mut add_source = conn
        .prepare("INSERT INTO suppression_sources (suppression_id, source_key) VALUES (?1, ?2)")?;
    super::reconcile(
        conn,
        current,
        next,
        "DELETE FROM diagnostic_suppressions WHERE position = ?1",
        |position, rule| {
            let id = add_rule.insert(params![
                position,
                rule.key,
                rule.code.as_str(),
                rule.game_version
            ])?;
            for (name, value) in &rule.params {
                add_param.execute(params![id, name, value])?;
            }
            for package in &rule.related_packages {
                add_package.execute(params![id, package])?;
            }
            for source in &rule.source_keys {
                add_source.execute(params![id, source])?;
            }
            Ok(())
        },
    )
}

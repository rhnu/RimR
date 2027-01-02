use std::error::Error;

use rimr_core::{
    ActiveModList, Alias, Diagnostic, DiagnosticCode, DiagnosticIdentity, EntryId, GroupChild,
    LibrarySettings, ModListEntry, ModListId, ModTagBinding, ModsConfig, PackageId, Severity,
    TagDef, TagId, flatten_active_mods, mod_list_from_active_mods,
};
use serde_json::json;

use super::*;

struct FixedClock;

impl Clock for FixedClock {
    fn now_rfc3339(&self) -> String { "2026-01-01T00:00:00Z".into() }
}

#[test]
fn old_mod_lists_use_entries_and_receive_fresh_identity() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    for version in [1, 2] {
        let mut value = json!({
            "kind": "modList", "formatVersion": version, "exportedAt": "old",
            "modList": {
                "formatVersion": version, "id": "named-list", "name": "Imported",
                "activeMods": ["stale"],
                "entries": [{"kind": "mod", "id": "mod-a", "identity": {"packageId": "actual"}}]
            }
        });
        if version == 1 {
            value["modList"].as_object_mut().unwrap().remove("entries");
            value["modList"]["activeMods"] = json!(["actual"]);
        }
        let bytes = serde_json::to_vec(&value).unwrap();
        let file = serializer.import_mod_list(&bytes).unwrap();
        let another = serializer.import_mod_list(&bytes).unwrap();
        assert_eq!(flatten_active_mods(&file.mod_list.entries), ["actual"]);
        assert_ne!(file.mod_list.id, another.mod_list.id);
        assert_ne!(file.mod_list.entries, another.mod_list.entries);
        assert_eq!(file.format_version, 4);
    }
}

#[test]
fn old_settings_remap_tag_references_for_both_portable_versions() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    for version in [1, 2] {
        let bytes = serde_json::to_vec(&json!({
            "kind": "librarySettings", "formatVersion": version, "exportedAt": "old",
            "settings": {
                "formatVersion": version, "aliases": [],
                "tagDefs": [{"id": "favorite", "name": "Favorite"}],
                "modTags": [{"identity": {"packageId": "a"}, "tagIds": ["favorite"]}]
            }
        }))
        .unwrap();
        let file = serializer.import_library_settings(&bytes).unwrap();
        assert_eq!(
            file.settings.mod_tags[0].tag_ids,
            [file.settings.tag_defs[0].id]
        );
        assert_eq!(file.settings.tag_defs[0].id.as_uuid().get_version_num(), 4);
    }
}

#[test]
fn historical_game_backups_keep_extra_metadata() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let v1 = json!({
        "format_version": 1, "backup_at": "old", "game_version": "1.6",
        "active_mods": ["a"], "known_expansions": ["dlc"],
        "rimr_meta": {"note": "note", "tags": ["favorite"], "groups": [{"custom": "data"}]}
    });
    let old = serializer
        .import_game_config_backup(&serde_json::to_vec(&v1).unwrap())
        .unwrap();
    assert_eq!(old.note.as_deref(), Some("note"));
    assert_eq!(old.tags, ["favorite"]);
    assert_eq!(old.groups, [json!({"custom": "data"})]);
    for version in [2, 3] {
        let flat = json!({
            "kind": "gameConfigBackup", "formatVersion": version, "backupAt": "old", "gameVersion": "1.6",
            "activeMods": ["a"], "knownExpansions": ["dlc"], "note": "note", "tags": ["favorite"],
            "groups": [{"custom": "data"}]
        });
        let newer = serializer
            .import_game_config_backup(&serde_json::to_vec(&flat).unwrap())
            .unwrap();
        assert_eq!(old, newer);
    }
}

#[test]
fn future_versions_wrong_kind_and_current_legacy_payload_are_rejected() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let future = serializer
        .import_mod_list(br#"{"kind":"modList","formatVersion":5}"#)
        .unwrap_err();
    assert!(matches!(
        future
            .source()
            .unwrap()
            .downcast_ref::<RimrFileParseError>(),
        Some(RimrFileParseError::UnsupportedFormatVersion { found: 5, .. })
    ));
    assert!(
        serializer
            .import_mod_list(br#"{"kind":"librarySettings","formatVersion":3}"#)
            .is_err()
    );
    let current_with_old_payload = json!({"kind":"modList","formatVersion":3,"exportedAt":"now", "modList":{"formatVersion":2,"id":"old-name","name":"Old","entries":[]}});
    assert!(
        serializer
            .import_mod_list(&serde_json::to_vec(&current_with_old_payload).unwrap())
            .is_err()
    );
}

#[test]
fn malformed_json_retains_source_and_duplicate_entry_ids_are_rejected() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let malformed = serializer.import_mod_list(b"{").unwrap_err();
    assert!(
        malformed
            .source()
            .unwrap()
            .downcast_ref::<serde_json::Error>()
            .is_some()
    );
    let mut list = mod_list_from_active_mods(ModListId::new(), "List", &["a".into()]);
    list.entries.push(list.entries[0].clone());
    assert!(serializer.export_mod_list(&list, None).is_err());
    let value = json!({"kind":"modList","formatVersion":3,"exportedAt":"now", "modList":list});
    let duplicate = serializer
        .import_mod_list(&serde_json::to_vec(&value).unwrap())
        .unwrap_err();
    assert_eq!(duplicate.code, AppErrorCode::BackupInvalid);
}

#[test]
fn old_payloads_validate_references_and_do_not_collapse_repeated_mods() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let missing = br#"{"kind":"librarySettings","formatVersion":2,"exportedAt":"old",
        "settings":{"modTags":[{"identity":{"packageId":"a"},"tagIds":["missing"]}]}}"#;
    assert!(serializer.import_library_settings(missing).is_err());
    let repeated = br#"{"kind":"modList","formatVersion":1,"exportedAt":"old",
        "modList":{"name":"Old","activeMods":["a","a"]}}"#;
    let list = serializer.import_mod_list(repeated).unwrap().mod_list;
    assert_eq!(flatten_active_mods(&list.entries), ["a", "a"]);
    assert_ne!(list.entries[0], list.entries[1]);
}

#[test]
fn version_three_documents_keep_lists_and_shared_settings_readable() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let bytes = br#"{"kind":"modList","formatVersion":3,"exportedAt":"old",
        "modList":{"id":"9b0cb512-6446-4b4b-853d-95d7954b34e7","revision":7,"name":"V3",
          "entries":[{"kind":"mod","id":"086d0861-13bf-4450-a3ba-1f354278fedc",
          "identity":{"packageId":"a_steam","sourceKey":"private"}}]}}"#;
    let list = serializer.import_mod_list(bytes).unwrap().mod_list;
    assert_eq!(flatten_active_mods(&list.entries), ["a_steam"]);
    let settings = br#"{"kind":"librarySettings","formatVersion":3,"exportedAt":"old",
        "settings":{"revision":3,"aliases":[{"identity":{"packageId":"a"},"displayAlias":"Alpha"}]}}"#;
    let imported = serializer.import_library_settings(settings).unwrap();
    assert_eq!(imported.settings.aliases[0].display_alias, "Alpha");
    let mut wrong_version: Value = serde_json::from_slice(bytes).unwrap();
    wrong_version["formatVersion"] = json!(4);
    assert!(
        serializer
            .import_mod_list(&serde_json::to_vec(&wrong_version).unwrap())
            .is_err()
    );
}

#[test]
fn portable_list_keeps_order_and_group_state_without_local_identity() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let mut list = mod_list_from_active_mods(ModListId::new(), "List", &["a".into()]);
    list.revision = 10;
    list.note = Some("Description".into());
    let workshop = identity("a_steam".into());
    let child_id = EntryId::new();
    list.entries.push(ModListEntry::Group {
        id: EntryId::new(),
        name: "Tools".into(),
        collapsed: true,
        entries: vec![
            GroupChild {
                id: child_id,
                active: true,
                identity: workshop,
            },
            GroupChild {
                id: EntryId::new(),
                active: false,
                identity: identity("inactive".into()),
            },
        ],
    });
    list.entries.push(ModListEntry::Separator {
        id: EntryId::new(),
        title: "End".into(),
        note: Some("Note".into()),
        color: Some("#abcdef".into()),
    });
    let exported = serializer
        .export_mod_list(&list, Some("1.7".into()))
        .unwrap();
    assert_eq!(exported.file.mod_list.id, list.id);
    let value: Value = serde_json::from_str(&exported.json).unwrap();
    assert_eq!(value["formatVersion"], 4);
    assert_eq!(
        value["modList"]["entries"][1]["entries"][0]["loadId"],
        "a_steam"
    );
    assert!(value["modList"].get("activeMods").is_none());
    assert!(value["modList"].get("revision").is_none());
    assert!(!exported.json.contains(&list.id.to_string()));
    assert!(!exported.json.contains(&child_id.to_string()));
    let imported = serializer
        .import_mod_list(exported.json.as_bytes())
        .unwrap();
    assert_eq!(imported.game_version.as_deref(), Some("1.7"));
    assert_ne!(imported.mod_list.id, list.id);
    assert_eq!(imported.mod_list.revision, 0);
    assert_eq!(imported.mod_list.note, list.note);
    assert_eq!(
        flatten_active_mods(&imported.mod_list.entries),
        ["a", "a_steam"]
    );
    let ModListEntry::Group {
        entries, collapsed, ..
    } = &imported.mod_list.entries[1]
    else {
        panic!()
    };
    assert!(collapsed);
    assert_ne!(entries[0].id, child_id);
    assert_eq!(entries[1].identity.package_id, "inactive");
    assert!(!entries[1].active);
    let ModListEntry::Separator {
        title, note, color, ..
    } = &imported.mod_list.entries[2]
    else {
        panic!()
    };
    assert_eq!(title, "End");
    assert_eq!(note.as_deref(), Some("Note"));
    assert_eq!(color.as_deref(), Some("#abcdef"));
}

#[test]
fn settings_keep_stable_tags_and_only_portable_diagnostic_rules() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let package = identity("a".into());
    let first = TagId::new();
    let second = TagId::new();
    let installation = Diagnostic::new(Severity::Error, DiagnosticCode::SourceReadFailed, "read")
        .with_suppression_identity(DiagnosticIdentity::new().with_sources(["private-path".into()]))
        .with_param("sourceKey", "private-path")
        .suppression()
        .unwrap();
    let logical = Diagnostic::new(
        Severity::Warning,
        DiagnosticCode::ActiveModMissing,
        "missing",
    )
    .with_related_packages(vec![PackageId::new("a")])
    .with_suppression_identity(DiagnosticIdentity::new().with_field("packageId", "a"))
    .with_param("packageId", "a")
    .with_param("usedPath", "private-path")
    .suppression()
    .unwrap();
    let mut settings = LibrarySettings {
        revision: 5,
        aliases: vec![Alias {
            identity: package.clone(),
            display_alias: "Alpha".into(),
        }],
        tag_defs: vec![
            TagDef {
                id: first,
                name: "Tools".into(),
                color: None,
            },
            TagDef {
                id: second,
                name: "Favorite".into(),
                color: Some("#123456".into()),
            },
        ],
        mod_tags: vec![ModTagBinding {
            identity: package,
            tag_ids: vec![second, first],
        }],
        diagnostic_suppressions: vec![logical.clone(), installation],
    };
    let exported = serializer.export_library_settings(&settings).unwrap();
    let mut value: Value = serde_json::from_str(&exported.json).unwrap();
    assert_eq!(value["formatVersion"], 4);
    assert!(value["settings"].get("revision").is_none());
    assert!(!exported.json.contains("private-path"));
    let imported = serializer
        .import_library_settings(exported.json.as_bytes())
        .unwrap()
        .settings;
    assert_eq!(imported, exported.file.settings);
    assert_eq!(imported.aliases[0].identity.package_id, "a");
    assert_eq!(imported.aliases[0].display_alias, "Alpha");
    assert_eq!(imported.tag_defs, settings.tag_defs);
    assert_eq!(imported.mod_tags[0].tag_ids, [second, first]);
    assert_eq!(imported.diagnostic_suppressions.len(), 1);
    assert_eq!(imported.diagnostic_suppressions[0].key, logical.key);
    assert_eq!(imported.diagnostic_suppressions[0].params["packageId"], "a");
    value["settings"]["diagnosticSuppressions"][0]["gameVersion"] = json!("1.8");
    assert!(
        serializer
            .import_library_settings(&serde_json::to_vec(&value).unwrap())
            .is_err()
    );
    settings.diagnostic_suppressions.push(logical);
    assert!(serializer.export_library_settings(&settings).is_err());
}

#[test]
fn game_backup_keeps_version_order_and_expansions() {
    let serializer = RimrFileSerializer::new(&FixedClock);
    let config = ModsConfig {
        version: "1.7".into(),
        active_mods: vec![PackageId::new("b"), PackageId::new("a_steam")],
        known_expansions: vec![PackageId::new("dlc")],
    };
    let active = ActiveModList::from_slice(&config.active_mods);
    let exported = serializer
        .export_game_config_backup(&active, &config, Some("Note".into()))
        .unwrap();
    let mut value: Value = serde_json::from_str(&exported.json).unwrap();
    assert_eq!(value["formatVersion"], 4);
    let imported = serializer
        .import_game_config_backup(exported.json.as_bytes())
        .unwrap();
    assert_eq!(imported.game_version, "1.7");
    assert_eq!(imported.active_mods, ["b", "a_steam"]);
    assert_eq!(imported.known_expansions, ["dlc"]);
    assert_eq!(imported.note.as_deref(), Some("Note"));
    value["config"]["activeMods"] = json!([""]);
    assert!(
        serializer
            .import_game_config_backup(&serde_json::to_vec(&value).unwrap())
            .is_err()
    );
}

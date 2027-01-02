use rimr_core::flatten_active_mods;
use serde_json::json;

use super::*;

#[test]
fn preserves_list_identity_and_missing_entries_without_installation_hints() {
    let id = ModListId::new();
    let source: SnapshotV1 = serde_json::from_value(json!({
        "schemaVersion": 1,
        "settings": {
            "revision": 7,
            "aliases": [{
                "identity": {"packageId": "author.mod", "sourceKey": "old"},
                "displayAlias": "Keep"
            }]
        },
        "currentModListId": id,
        "modLists": [{
            "id": id, "revision": 2, "name": "Custom",
            "entries": [{
                "kind": "mod", "id": rimr_core::EntryId::new(), "active": true,
                "identity": {
                    "packageId": "author.mod_steam", "sourceKey": "old",
                    "sourceKind": "workshop", "steamAppId": 42
                }
            }]
        }]
    }))
    .unwrap();
    source.validate().unwrap();
    let list = &source.mod_lists[0];
    assert_eq!(list.id, id);
    assert_eq!(list.revision, 2);
    assert_eq!(flatten_active_mods(&list.entries), ["author.mod_steam"]);
    assert_eq!(source.settings.aliases[0].display_alias, "Keep");
    assert_eq!(source.settings.aliases[0].identity.package_id, "author.mod");
    assert_eq!(source.settings.revision, 7);
}

#[test]
fn invalid_selection_and_future_versions_are_rejected() {
    let mut source = SnapshotV1 {
        schema_version: 1,
        settings: LibrarySettings::default(),
        mod_lists: vec![],
        current_mod_list_id: Some(ModListId::new()),
    };
    assert!(source.validate().is_err());
    source.current_mod_list_id = None;
    source.schema_version = 2;
    assert!(source.validate().is_err());
}

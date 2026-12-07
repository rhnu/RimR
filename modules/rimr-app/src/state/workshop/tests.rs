use rimr_core::{ModCatalog, ModMetadata, ModSourceKey, PackageId, ValidateOpts};

use super::*;
use crate::app_config::AppConfig;

#[test]
fn resolves_specific_workshop_copy_without_using_its_package_id_or_touching_disk() {
    let mut config = AppConfig::default();
    config.paths.workshop_mods_dir = Some("workshop".into());
    let state = AppState::with_config(None, config, None, None, false);
    let mut catalog = ModCatalog::new();
    for (path, kind) in [
        ("local/22", SourceKind::Local),
        ("workshop/22", SourceKind::Workshop),
        ("other/33", SourceKind::Workshop),
        ("workshop/group/44", SourceKind::Workshop),
    ] {
        let mut item = ModMetadata::invalid(ModSourceKey::new(path), kind);
        item.package_id = PackageId::new("shared.package");
        catalog.insert(item);
    }
    state
        .write_state()
        .unwrap()
        .workspace
        .replace_catalog(catalog, ValidateOpts::default());
    let session = state.read_state().unwrap();
    assert_eq!(
        workshop_item(&session, "workshop/22").unwrap().numeric(),
        22
    );
    for source in ["local/22", "other/33", "workshop/group/44", "workshop/55"] {
        assert_eq!(
            workshop_item(&session, source).unwrap_err().code,
            AppErrorCode::PathInvalid
        );
    }
}

use std::path::Path;

use rimr_core::{ModCatalog, ModsConfig};

use super::{AppState, PackageId, ensure_separate_roots, invalidate_catalog};
use crate::{AppErrorCode, app_config::AppConfig, rules::ValidateOpts};

#[test]
fn equal_or_nested_mod_roots_are_rejected() {
    let workshop = Path::new("games/workshop");
    for local in [
        workshop,
        Path::new("games"),
        Path::new("games/workshop/Mods"),
    ] {
        let error = ensure_separate_roots(workshop, local).unwrap_err();
        assert_eq!(error.code, AppErrorCode::PathInvalid);
        assert_eq!(error.path.as_deref(), Some(local));
    }
    assert!(ensure_separate_roots(workshop, Path::new("games/workshop-local")).is_ok());
}

#[test]
fn invalidating_the_copied_catalog_preserves_loaded_game_configuration() {
    let app = AppState::with_config(None, AppConfig::default(), None, None, false);
    let mut state = app.write_state().unwrap();
    let config = ModsConfig {
        version: "1.7".into(),
        active_mods: vec![PackageId::new("test.active")],
        known_expansions: Vec::new(),
    };
    state.workspace.replace_game_config(config.clone());
    state
        .workspace
        .replace_catalog(ModCatalog::new(), ValidateOpts::default());

    invalidate_catalog(&mut state);

    assert!(state.workspace.catalog().is_none());
    assert_eq!(state.workspace.mods_config(), Some(&config));
    assert_eq!(
        state.workspace.active_mods().unwrap().as_slice(),
        &config.active_mods
    );
}

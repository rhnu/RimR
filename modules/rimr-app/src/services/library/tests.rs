use super::*;
use crate::validation::validate_mod_list;

#[test]
fn only_current_revision_can_be_saved() {
    assert_eq!(next_revision(7, 7).unwrap(), 8);
    assert_eq!(
        next_revision(6, 7).unwrap_err().code,
        AppErrorCode::Conflict
    );
    assert!(next_revision(u32::MAX, u32::MAX).is_err());
}

#[test]
fn copying_preserves_load_ids_but_assigns_new_identities() {
    let mut base = initial_list(Some(&["absent_steam".into()]), None);
    base.revision = 8;
    let copy = new_list("Copy".into(), Some(base.clone()), None);
    assert_ne!(base.id, copy.id);
    assert_eq!(copy.revision, 0);
    assert_eq!(
        rimr_core::flatten_active_mods(&copy.entries),
        ["absent_steam"]
    );
    let mut combined = base;
    combined.entries.extend(copy.entries);
    validate_mod_list(&combined).unwrap();
    combined.entries.push(combined.entries[0].clone());
    assert!(validate_mod_list(&combined).is_err());
}

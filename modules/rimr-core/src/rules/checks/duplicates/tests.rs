use super::*;
use crate::{domain::ModMetadata, ports::SourceKind};

fn meta(package_id: &str, kind: SourceKind, source_key: &str) -> ModMetadata {
    let mut metadata = ModMetadata::invalid(ModSourceKey::new(source_key), kind);
    metadata.package_id = PackageId::new(package_id);
    metadata
}

#[test]
fn names_the_copy_that_wins_and_the_ones_that_are_ignored() {
    let mut catalog = ModCatalog::new();
    catalog.insert(meta("foo.bar", SourceKind::Local, "first"));
    catalog.insert(meta("foo.bar", SourceKind::Local, "second"));

    let mut report = ValidationReport::default();
    check_duplicates(&catalog, &ActiveModList::empty(), &mut report);

    assert_eq!(report.warnings.len(), 1);
    let params = &report.warnings[0].params;
    assert_eq!(params["usedPath"], "first");
    assert_eq!(params["shadowedPaths"], "second");
}

#[test]
fn a_local_copy_is_informational_until_both_copies_are_active() {
    let mut catalog = ModCatalog::new();
    catalog.insert(meta("foo.bar", SourceKind::Local, "local"));
    catalog.insert(meta("foo.bar", SourceKind::Workshop, "12345"));

    let mut report = ValidationReport::default();
    check_duplicates(&catalog, &ActiveModList::empty(), &mut report);
    assert_eq!(report.infos[0].code, DiagnosticCode::PackageIdLocalOverride);
    assert!(report.warnings.is_empty());

    let list =
        ActiveModList::from_slice(&[PackageId::new("foo.bar"), PackageId::new("foo.bar_steam")]);
    let mut report = ValidationReport::default();
    check_duplicates(&catalog, &list, &mut report);
    assert_eq!(report.warnings[0].code, DiagnosticCode::BothCopiesActive);
    assert_ne!(
        report.warnings[0].suppression().unwrap().key,
        report.infos[0].suppression().unwrap().key
    );
}

#[test]
fn workshop_duplicates_with_unknown_order_do_not_report_a_winner() {
    let mut catalog = ModCatalog::new();
    catalog.insert(meta("foo.bar", SourceKind::Workshop, "111"));
    catalog.insert(meta("foo.bar", SourceKind::Workshop, "222"));

    let mut report = ValidationReport::default();
    check_duplicates(&catalog, &ActiveModList::empty(), &mut report);
    let warning = &report.warnings[0];
    assert_eq!(warning.params["uncertainLoadIds"], "foo.bar");
    assert_eq!(warning.params["usedPaths"], "");
    assert_eq!(warning.params["shadowedPaths"], "");
}

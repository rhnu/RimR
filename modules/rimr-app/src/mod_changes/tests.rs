use super::*;

fn item(version: &str, updated_at: Option<u64>) -> Observation {
    Observation {
        package_id: "author.mod".into(),
        name: None,
        sample: Sample {
            version: version.into(),
            updated_at,
        },
    }
}

#[test]
fn first_snapshot_is_not_an_update_and_a_new_root_has_no_history() {
    let first = Record::observe(None, item("a", Some(120)), None, 150);
    assert_eq!(first.kind, ChangeKind::Baseline);
    assert_eq!(first.since(Some(100)), Timing::Uncertain);
    assert_eq!(first.since(Some(120)), Timing::No);
    assert_eq!(first.since(None), Timing::No);
    let added = Record::observe(None, item("b", Some(45)), Some(150), 200);
    assert_eq!(added.kind, ChangeKind::Added);
    assert_eq!(added.since(Some(100)), Timing::Yes);
}

#[test]
fn delayed_download_and_rollback_use_observation_bounds_not_publication_order() {
    let old = Record::observe(None, item("a", Some(80)), None, 120);
    let new = Record::observe(Some(old), item("b", Some(50)), Some(120), 200);
    assert_eq!(new.kind, ChangeKind::Updated);
    assert_eq!(new.since(Some(100)), Timing::Yes);
    assert_eq!(new.since(Some(140)), Timing::Uncertain);
    let same = Record::observe(Some(new), item("b", Some(50)), Some(200), 310);
    assert_eq!(same.detected_at, 200);
    assert_eq!(same.since(Some(140)), Timing::Uncertain);
    assert_eq!(same.since(Some(200)), Timing::No);
}

#[test]
fn a_failed_scan_does_not_confirm_an_ambiguous_change() {
    let old = Record::observe(None, item("a", None), None, 100);
    let changed = Record::observe(Some(old), item("b", None), Some(200), 300);
    assert_eq!(changed.since(Some(150)), Timing::Uncertain);
    let removed = changed.removed(400);
    assert_eq!(removed.kind, ChangeKind::Removed);
    assert_eq!(removed.since(Some(250)), Timing::Yes);
    let returned = Record::observe(Some(removed), item("b", None), Some(400), 500);
    assert_eq!(returned.kind, ChangeKind::Added);
}

#[test]
fn only_a_plausible_new_version_time_resolves_an_overlapping_interval() {
    for (updated, expected) in [
        (150, Timing::Yes),
        (2000, Timing::Uncertain),
        (140, Timing::Uncertain),
    ] {
        let first = Record::observe(None, item("a", Some(10)), None, 100);
        let changed = Record::observe(Some(first), item("b", Some(updated)), Some(100), 200);
        assert_eq!(changed.since(Some(140)), expected);
    }
}

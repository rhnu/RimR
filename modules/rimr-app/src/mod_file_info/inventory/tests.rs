use std::{
    path::Path,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use super::{FileInventory, unix_millis};

fn inventory(files: &[(&str, u64, SystemTime)]) -> FileInventory {
    let mut inventory = FileInventory::default();
    for &(path, size, modified) in files {
        inventory.record(Path::new(path), size, modified);
    }
    inventory
}

#[test]
fn enumeration_order_does_not_affect_the_fingerprint_or_latest_time() {
    let early = ("Defs/A.xml", 123, UNIX_EPOCH + Duration::from_secs(1));
    let late = (
        "1.7/Defs/A.xml",
        456,
        UNIX_EPOCH + Duration::from_millis(2025),
    );
    let files = inventory(&[late, early]);
    assert_eq!(files.latest.and_then(unix_millis), Some(2025));
    assert_eq!(files.fingerprint(), inventory(&[early, late]).fingerprint());
}

#[test]
fn identifies_changes_even_when_the_latest_timestamp_and_total_size_stay_the_same() {
    let latest = ("About/About.xml", 15, UNIX_EPOCH + Duration::from_secs(2));
    let first = ("Defs/A.xml", 11, UNIX_EPOCH);
    let second = ("Defs/B.xml", 22, UNIX_EPOCH);
    let original = inventory(&[first, second, latest]).fingerprint();
    for changed in [
        [("1.7/Defs/A.xml", 11, UNIX_EPOCH), second, latest],
        [
            ("Defs/A.xml", 22, UNIX_EPOCH),
            ("Defs/B.xml", 11, UNIX_EPOCH),
            latest,
        ],
        [
            ("Defs/A.xml", 11, UNIX_EPOCH + Duration::from_micros(1)),
            second,
            latest,
        ],
    ] {
        assert_ne!(original, inventory(&changed).fingerprint());
    }
}

#[test]
fn distinguishes_empty_files_and_pre_epoch_times_without_inventing_timestamps() {
    let empty = inventory(&[]);
    let delta = Duration::from_micros(1);
    let before = inventory(&[("empty", 0, UNIX_EPOCH - delta)]);
    let after = inventory(&[("empty", 0, UNIX_EPOCH + delta)]);
    assert_eq!(empty.latest, None);
    assert_eq!(before.latest.and_then(unix_millis), None);
    assert_eq!(after.latest.and_then(unix_millis), Some(0));
    let digest = before.fingerprint();
    assert_ne!(digest, empty.fingerprint());
    assert_ne!(digest, after.fingerprint());
}

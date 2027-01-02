use super::*;

const SAMPLE_ACF: &str = r#""AppWorkshop"
{
    "appid"     "294100"
    "WorkshopItemsInstalled"
    {
        "2009463077"
        {
            "timeupdated"   "1700000000"
            "manifest"      "1234567890123456789"
        }
        "837975145"
        {
            "timeupdated"   "1699000000"
        }
    }
    "WorkshopItemDetails"
    {
        "02009463077"
        {
            "manifest"      "456"
            "timeupdated"   "1700050000"
            "timetouched"   "1700100000"
            "latest_manifest" "18446744073709551614"
            "latest_timeupdated" "1700200000"
        }
        "837975145"
        {
            "timeupdated"   "1699000000"
            "timetouched"   "1699100000"
        }
        "999999999"
        {
            "timeupdated"   "1680000000"
            "timetouched"   "1680100000"
        }
    }
}"#;

#[test]
fn joins_numeric_ids_without_confusing_installed_and_known_versions() {
    let manifest = parse_appworkshop_acf(SAMPLE_ACF).unwrap();
    let installed = manifest.installed(2_009_463_077).unwrap();
    assert_eq!(installed.manifest.as_deref(), Some("1234567890123456789"));
    assert_eq!(installed.updated_at_ms, Some(1_700_000_000_000));
    let details = manifest.items[&2_009_463_077].details.as_ref().unwrap();
    assert_eq!(details.manifest.as_deref(), Some("456"));
    assert_eq!(details.updated_at_ms, Some(1_700_050_000_000));
    assert_eq!(details.touched_at_ms, Some(1_700_100_000_000));
    assert_eq!(
        details.latest_manifest.as_deref(),
        Some("18446744073709551614")
    );
    assert_eq!(details.latest_updated_at_ms, Some(1_700_200_000_000));

    let without_manifest = manifest.installed(837_975_145).unwrap();
    assert_eq!(without_manifest.manifest, None);
    assert_eq!(without_manifest.updated_at_ms, Some(1_699_000_000_000));
    assert!(manifest.installed(999_999_999).is_none());
    let details_only = manifest.items[&999_999_999].details.as_ref().unwrap();
    assert_eq!(details_only.updated_at_ms, Some(1_680_000_000_000));
    assert_eq!(details_only.touched_at_ms, Some(1_680_100_000_000));
    assert_eq!(manifest.into_items().len(), 3);
}

#[test]
fn handles_empty_acf() {
    let empty = r#""AppWorkshop"
{
    "appid"     "294100"
}"#;
    assert_eq!(parse_appworkshop_acf(empty).unwrap().into_items().len(), 0);
}

#[test]
fn computes_acf_path_for_library() {
    let path = appworkshop_acf_path(Path::new("SteamLibrary"));
    assert_eq!(
        path,
        PathBuf::from("SteamLibrary/steamapps/workshop/appworkshop_294100.acf")
    );
}

#[test]
fn missing_or_invalid_installation_data_never_uses_details_as_a_fallback() {
    let acf = r#""AppWorkshop"
{
    "WorkshopItemsInstalled"
    {
        "123" { "manifest" "111" }
        "124" { "timeupdated" "0" "manifest" "0" }
        "125" { "timeupdated" "18446744073709551615" }
        "bad" { "manifest" "222" }
        "0"   { "manifest" "333" }
    }
    "WorkshopItemDetails"
    {
        "123" { "timeupdated" "999" "timetouched" "0" "latest_timeupdated" "bad" }
        "124" { "timeupdated" "111" "manifest" "876" "latest_manifest" "999" }
    }
}"#;
    let manifest = parse_appworkshop_acf(acf).unwrap();
    assert_eq!(
        manifest.installed(123).unwrap().manifest.as_deref(),
        Some("111")
    );
    assert_eq!(manifest.installed(124).unwrap().manifest, None);
    for id in 123..=125 {
        assert_eq!(manifest.installed(id).unwrap().updated_at_ms, None);
    }
    let details = manifest.items[&123].details.as_ref().unwrap();
    assert_eq!(details.touched_at_ms, None);
    assert_eq!(details.latest_updated_at_ms, None);
    assert_eq!(manifest.into_items().len(), 3);
}

#[test]
fn rejects_another_games_acf_or_ambiguous_installed_versions() {
    assert!(matches!(
        parse_appworkshop_acf(r#""AppWorkshop" { "appid" "123" }"#),
        Err(AcfError::WrongManifest)
    ));
    let conflicting = r#""AppWorkshop" {
        "WorkshopItemsInstalled" { "123" { "manifest" "1" } "0123" { "manifest" "2" } }
    }"#;
    assert!(matches!(
        parse_appworkshop_acf(conflicting),
        Err(AcfError::DuplicateId(123))
    ));
}

#[test]
fn resolves_only_the_configured_rimworld_content_tree() {
    assert_eq!(
        appworkshop_acf_from_mods_dir(Path::new("Library/SteamApps/Workshop/content/294100")),
        Some(PathBuf::from(
            "Library/SteamApps/Workshop/appworkshop_294100.acf"
        ))
    );
    for unrelated in [
        "Library/steamapps/workshop/content/123",
        "Library/steamapps/common/RimWorld/Mods",
    ] {
        assert_eq!(appworkshop_acf_from_mods_dir(Path::new(unrelated)), None);
    }
}

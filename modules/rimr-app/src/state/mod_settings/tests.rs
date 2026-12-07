use super::SettingsNames;

#[test]
fn workshop_and_local_copies_with_the_same_folder_share_all_handles() {
    let copies = [
        ("123", "a.mod"),
        ("123", "a.mod"),
        ("1234", "b.mod"),
        ("Local Copy", "a.mod"),
    ];
    let names = SettingsNames::new("123", "a.mod", copies.into_iter());
    assert!(names.matches("Mod_123_MyMod.xml"));
    assert!(names.matches("Mod_123_Second_Mod.xml"));
    for other in [
        "Mod_1234_MyMod.xml",
        "Mod_Local Copy_MyMod.xml",
        "ModsConfig.xml",
        "Mod_123_.xml",
        "Mod_123_MyMod.xml.bak",
    ] {
        assert!(!names.matches(other), "{other}");
    }
}

#[test]
fn game_sanitizes_the_complete_name_including_folder_boundaries() {
    let names = SettingsNames::new("!My ##& Mod!", "a.mod", std::iter::empty());
    assert!(names.matches("Mod__My _ Mod__Main.xml"));
    assert!(!names.matches("Mod_!My ##& Mod!_Main.xml"));
}

#[test]
fn ambiguous_underscores_do_not_open_another_installed_mods_file() {
    let folders = [("Core", "a.mod"), ("Core_Ext", "b.mod")];
    for (folder, package) in folders {
        let names = SettingsNames::new(folder, package, folders.into_iter());
        assert!(!names.matches("Mod_Core_Ext_Main.xml"));
    }
    assert!(SettingsNames::new("Core", "a.mod", folders.into_iter()).matches("Mod_Core_Main.xml"));
}

#[test]
fn different_packages_with_colliding_sanitized_folder_names_are_ambiguous() {
    let folders = [("Mod#One", "a.mod"), ("Mod_One", "b.mod")];
    for (folder, package) in folders {
        assert!(
            !SettingsNames::new(folder, package, folders.into_iter())
                .matches("Mod_Mod_One_Main.xml")
        );
    }
}

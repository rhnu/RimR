use super::*;

#[test]
fn parses_workshop_file_id_from_mod_path() {
    let path = Path::new("SteamLibrary")
        .join("steamapps")
        .join("workshop")
        .join("content")
        .join("294100")
        .join("2009463077");

    let file_id = workshop_file_id_from_mod_path(path).expect("workshop id should parse");

    assert_eq!(file_id.as_str(), "2009463077");
}

#[test]
fn rejects_non_numeric_workshop_directory_names() {
    let path = Path::new("SteamLibrary")
        .join("steamapps")
        .join("workshop")
        .join("content")
        .join("294100")
        .join("not-a-number");

    assert!(workshop_file_id_from_mod_path(path).is_none());
}

#[test]
fn validates_steam_file_id_range_and_keeps_its_text() {
    let file_id = WorkshopFileId::new("00042").expect("valid workshop id with leading zeros");
    assert_eq!(file_id.as_str(), "00042");
    assert_eq!(file_id.numeric(), 42);
    assert!(WorkshopFileId::new(u64::MAX.to_string()).is_some());
    assert!(WorkshopFileId::new((u128::from(u64::MAX) + 1).to_string()).is_none());
    assert!(WorkshopFileId::new("0").is_none());
    assert!(WorkshopFileId::new("+42").is_none());
}

#[test]
fn generates_steam_client_and_web_links() {
    let file_id = WorkshopFileId::new("2009463077").expect("valid workshop id");
    let links = WorkshopLinks::new(file_id);

    assert_eq!(
        links.steam_client_url(),
        "steam://url/CommunityFilePage/2009463077"
    );
    assert_eq!(
        links.web_url(),
        "https://steamcommunity.com/sharedfiles/filedetails/?id=2009463077"
    );
}

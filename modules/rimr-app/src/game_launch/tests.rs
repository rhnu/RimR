use time::macros::{datetime, offset};

use super::*;

#[test]
fn waylith_uses_header_offset_and_preserves_milliseconds() {
    let header = b"\xef\xbb\xbf=== Waylith log ===\r\nStarted:   2026-12-08 10:11:47.700 +08:00\r\nVersion:   1.7.5028.893\r\n\xe6";
    assert_eq!(
        waylith_start(header).and_then(unix_ms),
        Some(1_796_695_907_700)
    );
    let west = b"=== Waylith log ===\nStarted: 1969-12-31 20:30:00.012 -03:30\n";
    assert_eq!(waylith_start(west).and_then(unix_ms), Some(12));
}

#[test]
fn legacy_log_messages_and_incomplete_headers_are_not_start_times() {
    let body = b"Initialize engine version\nStarted: 2026-12-08 10:11:47.700 +08:00\n";
    assert_eq!(waylith_start(body), None);
    assert_eq!(
        waylith_start(b"=== Waylith log ===\nStarted: 2026-12-08 10:11:47.700"),
        None
    );
}

#[test]
fn steam_finds_latest_game_in_the_configured_installation_not_helpers_or_arguments() {
    let log = br#"partial record
[2026-12-07 21:45:50] AppID 294100 adding PID 11 as a tracked process "E:\Game\Steam\steamapps\common\RimWorld\RimWorldWin64.exe"
[2026-12-08 10:11:42] AppID 294100 adding PID 21396 as a tracked process "E:\Game\Steam\steamapps\common\RimWorld\RimWorld.exe -popupwindow"
[2026-12-08 15:30:00] AppID 294100 adding PID 95 as a tracked process "D:\Other\RimWorld\RimWorld.exe"
[2026-12-09 10:30:00] AppID 294100 adding PID 96 as a tracked process "E:\Game\Steam\steamapps\common\RimWorld\launcher.exe RimWorld.exe"
[2026-12-10 10:30:00] AppID 294100 adding PID 97 as a tracked process "E:\Game\Steam\steamapps\common\RimWorld\RimWorld.exe.bak"
[2026-12-11 10:30:00] AppID 123456 adding PID 98 as a tracked process "E:\Game\Steam\steamapps\common\RimWorld\RimWorld.exe"
[2027-01-02 19:55:19] AppID 294100 adding PID 19644 as a tracked process "E:\Game\RimR\rimr-steam-native.exe"
[2027-01-02 19:55:21] AppID 294100 no longer tracking PID 19644"#;
    assert_eq!(
        steam_start(log, "E:/Game/Steam/steamapps/common/RimWorld/"),
        Some(datetime!(2026-12-08 10:11:42))
    );
    assert_eq!(steam_start(log, "E:/Game/RimR"), None);
}

#[test]
fn steam_matches_quoted_executables_in_paths_with_spaces() {
    assert!(game_command(
        r#"""C:\Steam Library\RimWorld\RimWorldWin64.exe" -logFile Player.log""#,
        "c:/steam library/RimWorld"
    ));
    assert!(game_command(
        "/home/user/My Games/RimWorld/RimWorldLinux -popupwindow",
        "/home/user/My Games/RimWorld"
    ));
    assert!(game_command(
        "/Games/RimWorldMac.app/Contents/MacOS/RimWorldMac",
        "/Games/RimWorldMac.app"
    ));
}

#[test]
fn steam_rejects_skipped_or_repeated_local_times() {
    let spring = |at| {
        Some(if at < datetime!(2026-03-29 01:00 UTC) {
            offset!(+01:00)
        } else {
            offset!(+02:00)
        })
    };
    let autumn = |at| {
        Some(if at < datetime!(2026-10-25 01:00 UTC) {
            offset!(+02:00)
        } else {
            offset!(+01:00)
        })
    };
    assert_eq!(resolve_local(datetime!(2026-03-29 02:30), spring), None);
    assert_eq!(resolve_local(datetime!(2026-10-25 02:30), autumn), None);
    assert_eq!(
        resolve_local(datetime!(2026-03-29 03:30), spring),
        Some(datetime!(2026-03-29 01:30 UTC))
    );
}

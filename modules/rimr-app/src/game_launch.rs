//! Game start evidence, read on a blocking worker. File timestamps and Steam's
//! `LastPlayed` also reflect unrelated writes and `RimR`'s Workshop helper.
use std::{
    fs::File,
    io::{self, Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

use time::{Duration, OffsetDateTime, PrimitiveDateTime, UtcOffset, macros::format_description};

use crate::{app_config::PathsConfig, player_log::LogSource};

pub(crate) fn open_player_log(data: &Path, file_name: &str) -> (PathBuf, io::Result<File>) {
    let path = data.join("Logs").join(file_name);
    match File::open(&path) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            let path = data.join(file_name);
            let file = File::open(&path);
            (path, file)
        },
        result => (path, result),
    }
}

pub(crate) fn last_game_start(paths: &PathsConfig) -> Option<u64> {
    if let Some(data) = &paths.game_data_dir {
        let (path, file) = open_player_log(data, LogSource::PlayerLog.file_name());
        if let Some(header) = read_log(&path, file.and_then(|f| read_bytes(f, 256)))
            && let Some(start) = waylith_start(&header)
        {
            return unix_ms(start);
        }
    }

    let game = paths.game_dir.as_deref()?;
    let game_dir = game.to_str()?;
    let clients = match steamlocate::locate_all() {
        Ok(clients) => clients,
        Err(error) => {
            tracing::debug!(%error, "could not locate Steam for game start detection");
            Vec::new()
        },
    };
    // A configured Steam installation may not be registered with the OS.
    let library = game
        .ancestors()
        .find(|dir| dir.file_name().is_some_and(|name| name == "steamapps"))
        .and_then(Path::parent)
        .filter(|root| !clients.iter().any(|client| client.path() == *root));
    clients
        .iter()
        .map(steamlocate::SteamDir::path)
        .chain(library)
        .filter_map(|root| {
            let path = root.join("logs").join("gameprocess_log.txt");
            let tail = read_log(&path, steam_tail(&path))?;
            let local = steam_start(&tail, game_dir)?;
            let start = resolve_local(local, |instant| {
                UtcOffset::local_offset_at(instant)
                    .inspect_err(|error| {
                        tracing::debug!(%error, "could not determine Steam log time zone");
                    })
                    .ok()
            })?;
            unix_ms(start)
        })
        .max()
}

fn read_log(path: &Path, result: io::Result<Vec<u8>>) -> Option<Vec<u8>> {
    match result {
        Ok(bytes) => Some(bytes),
        Err(error) if error.kind() == io::ErrorKind::NotFound => None,
        Err(error) => {
            tracing::warn!(?path, %error, "could not read game launch log");
            None
        },
    }
}

fn read_bytes(file: File, limit: u64) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    file.take(limit).read_to_end(&mut bytes)?;
    Ok(bytes)
}

fn steam_tail(path: &Path) -> io::Result<Vec<u8>> {
    const LIMIT: u64 = 1024 * 1024;
    let mut file = File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(LIMIT);
    if start != 0 {
        file.seek(SeekFrom::Start(start))?;
    }
    read_bytes(file, LIMIT)
}

fn unix_ms(start: OffsetDateTime) -> Option<u64> {
    u64::try_from(start.unix_timestamp_nanos().div_euclid(1_000_000)).ok()
}

fn waylith_start(header: &[u8]) -> Option<OffsetDateTime> {
    // The bounded read can end in the middle of a UTF-8 character in a later line.
    let mut lines = header.split(|&byte| byte == b'\n');
    let title = str::from_utf8(lines.next()?)
        .ok()?
        .trim_start_matches('\u{feff}');
    if title.trim_end() != "=== Waylith log ===" {
        return None;
    }
    let started = str::from_utf8(lines.next()?)
        .ok()?
        .strip_prefix("Started:")?
        .trim();
    OffsetDateTime::parse(started, format_description!(
        "[year]-[month]-[day] [hour]:[minute]:[second].[subsecond digits:3] [offset_hour sign:mandatory]:[offset_minute]"
    )).inspect_err(|error| tracing::debug!(%error, "invalid Waylith game start")).ok()
}

fn steam_start(tail: &[u8], game_dir: &str) -> Option<PrimitiveDateTime> {
    tail.rsplit(|&byte| byte == b'\n').find_map(|line| {
        let line = str::from_utf8(line).ok()?.strip_prefix('[')?;
        let (stamp, event) = line.split_once("] AppID ")?;
        let (app, event) = event.split_once(" adding PID ")?;
        let (pid, command) = event.split_once(" as a tracked process ")?;
        if app.parse::<u32>().ok()? != rimr_steam::RIMWORLD_APP_ID
            || pid.parse::<u32>().ok()? == 0
            || !game_command(command, game_dir)
        {
            return None;
        }
        PrimitiveDateTime::parse(
            stamp,
            format_description!("[year]-[month]-[day] [hour]:[minute]:[second]"),
        )
        .inspect_err(|error| tracing::debug!(%error, "invalid Steam game start"))
        .ok()
    })
}

fn game_command(command: &str, game_dir: &str) -> bool {
    // Steam quotes the whole command, sometimes with separate executable quotes.
    // Match the configured directory first: it can contain spaces, and arguments
    // to a launcher or another tracked process must never count as the game.
    let game_dir = game_dir.trim_end_matches(['/', '\\']);
    let Some((dir, rest)) = command
        .trim_start_matches('"')
        .split_at_checked(game_dir.len())
    else {
        return false;
    };
    let Some(rest) = rest.strip_prefix(['/', '\\']) else {
        return false;
    };
    let executable = rest
        .split([' ', '\t', '"', '\r'])
        .next()
        .unwrap_or_default();
    if game_dir.starts_with('/') {
        return dir == game_dir
            && matches!(
                executable,
                "RimWorld"
                    | "RimWorldLinux"
                    | "RimWorldLinux.x86_64"
                    | "RimWorld.x86_64"
                    | "RimWorld.exe"
                    | "RimWorldWin64.exe"
                    | "Contents/MacOS/RimWorld"
                    | "Contents/MacOS/RimWorldMac"
            );
    }
    dir.bytes()
        .zip(game_dir.bytes())
        .all(|(a, b)| a.eq_ignore_ascii_case(&b) || matches!((a, b), (b'/', b'\\') | (b'\\', b'/')))
        && ["RimWorld.exe", "RimWorldWin64.exe", "RimWorldWin.exe"]
            .iter()
            .any(|name| executable.eq_ignore_ascii_case(name))
}

// Steam writes local wall time without a UTC offset. Check both sides of a
// daylight-saving transition and reject skipped or repeated clock readings.
fn resolve_local(
    local: PrimitiveDateTime,
    offset_at: impl Fn(OffsetDateTime) -> Option<UtcOffset>,
) -> Option<OffsetDateTime> {
    let utc = local.assume_utc();
    let before = offset_at(utc.checked_sub(Duration::days(1))?)?;
    let after = offset_at(utc.checked_add(Duration::days(1))?)?;
    let first = local.assume_offset(before);
    if before == after {
        return Some(first);
    }
    let second = local.assume_offset(after);
    match (offset_at(first)? == before, offset_at(second)? == after) {
        (true, false) => Some(first),
        (false, true) => Some(second),
        _ => None,
    }
}

#[cfg(test)]
mod tests;

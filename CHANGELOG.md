# Changelog

[简体中文](CHANGELOG.zh-CN.md)

## Unreleased

## 0.6.0

- Review Workshop version changes and local file changes since your last RimWorld or RimR launch. Choose when to get startup reminders in Settings.
- Sort inactive mods by the installed Workshop version’s update time, separately from the directory modification time.
- RimR now stores your library in SQLite. The first upgrade converts the 0.5.4 library and keeps the original JSON file.
- List, library settings and game backup exports use v4. Earlier exports remain readable. Installation paths and source-specific ignore rules stay on this computer.
- Review missing active and inactive mods together. Keep placeholders or remove selected or all missing entries from the draft. Apply skips placeholders. RimR only asks again when a mod goes missing.

## 0.5.4

- Fixed a Windows “Entry Point Not Found” dialog when scanning or unsubscribing from Workshop mods with newer RimWorld Steam libraries.
- Mod scans now wait up to two seconds for Steam, then continue with installed files. If Steam cannot load, the unsubscribe dialog explains the failure before any request is submitted.

## 0.5.3

- Fixed Ctrl and Shift selection across the full row in the disabled list. You can select catalog mods, disabled list entries, and group members together.
- Drag selected mods to enable them together. Group members stay in their original groups, and right-clicking a selected mod keeps the selection for applicable menu actions.

## 0.5.2

- Open mod settings files from the context menu on the Order page. Choose a file if the mod has several. The action is disabled when none are available.
- Unsubscribe from one or more Steam Workshop mods from the context menu on the Order page. The confirmation lists the Workshop items, and the results are shown for each item.
- Create a local copy of a Workshop mod to keep the installed version. If the destination already contains a local mod, RimR shows its path and skips the copy.
- See an informational notice when local and Workshop copies coexist, and a warning for conflicts such as multiple Workshop items with the same package ID. Syncing, importing from a save, and applying preserve explicit `_steam` loading IDs.
- The Order page remembers the search mode for the enabled and disabled lists separately.
- The update dialog shows release notes in the selected interface language when available.
- Fixed a false conflict warning when saving a mod list.
- The startup background follows the system's light or dark theme.

## 0.5.1

- When dragging a mod in the enabled list, a full-width insertion line and a highlighted target row mark the drop position. The drag preview stays near the pointer and switches sides at the window edge.

## 0.5.0

- Choose Filter or Highlight independently for the enabled and disabled lists on the Order page. Filter mode shows row numbers from the full list. In Highlight mode, press Enter or Shift+Enter to move between matches.
- When dragging in the filtered enabled list, the insertion indicator shows whether the mod will land above or below the target row, including at group boundaries.
- When RimR finds an update, the update dialog shows the same release notes as GitHub Releases.

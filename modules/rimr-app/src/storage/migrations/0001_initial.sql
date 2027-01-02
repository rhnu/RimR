-- RimR library. Installed copies belong to the live scan only.
PRAGMA application_id = 0x52494D52;

CREATE TABLE packages (
    package_id TEXT PRIMARY KEY NOT NULL
) STRICT;

CREATE TABLE mod_lists (
    id TEXT PRIMARY KEY NOT NULL,
    position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
    name TEXT NOT NULL,
    note TEXT,
    revision INTEGER NOT NULL CHECK (revision BETWEEN 0 AND 4294967295)
) STRICT;

CREATE TABLE library_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    current_list_id TEXT REFERENCES mod_lists(id)
) STRICT;

INSERT INTO library_state (singleton) VALUES (1);

-- All entry types and group children share a UUID namespace. A parent must
-- identify a group and belong to the same list as the child.
CREATE TABLE list_entries (
    id TEXT PRIMARY KEY NOT NULL,
    list_id TEXT NOT NULL REFERENCES mod_lists(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES list_groups(entry_id) ON DELETE CASCADE,
    position INTEGER NOT NULL CHECK (position >= 0),
    UNIQUE (list_id, id),
    FOREIGN KEY (list_id, parent_id) REFERENCES list_entries(list_id, id)
) STRICT;

-- NULL parents are distinct for SQLite uniqueness constraints.
CREATE UNIQUE INDEX list_root_order ON list_entries(list_id, position) WHERE parent_id IS NULL;
CREATE UNIQUE INDEX group_child_order ON list_entries(parent_id, position) WHERE parent_id IS NOT NULL;

-- Load IDs describe user intent even when no installed source can satisfy it.
CREATE TABLE mod_entries (
    entry_id TEXT PRIMARY KEY NOT NULL REFERENCES list_entries(id) ON DELETE CASCADE,
    load_id TEXT NOT NULL,
    active INTEGER NOT NULL CHECK (active IN (0, 1))
) STRICT;

CREATE TABLE list_groups (
    entry_id TEXT PRIMARY KEY NOT NULL REFERENCES list_entries(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    collapsed INTEGER NOT NULL CHECK (collapsed IN (0, 1))
) STRICT;

CREATE TABLE separators (
    entry_id TEXT PRIMARY KEY NOT NULL REFERENCES list_entries(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    note TEXT,
    color TEXT
) STRICT;

CREATE TABLE settings_state (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    revision INTEGER NOT NULL CHECK (revision BETWEEN 0 AND 4294967295)
) STRICT;
INSERT INTO settings_state (singleton, revision) VALUES (1, 0);

-- Logical package keys survive changes of installation. Only preserve a separate
-- spelling when the original identifier differs from its canonical key.
CREATE TABLE aliases (
    package_id TEXT PRIMARY KEY REFERENCES packages(package_id),
    original_package_id TEXT,
    position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
    display_alias TEXT NOT NULL
) STRICT;

CREATE TABLE tags (
    id TEXT PRIMARY KEY,
    position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
    name TEXT NOT NULL,
    color TEXT
) STRICT;

-- A binding may be empty. Its position and the order of its color segments are
-- independent of the global order of tag definitions.
CREATE TABLE tag_bindings (
    package_id TEXT PRIMARY KEY REFERENCES packages(package_id),
    original_package_id TEXT,
    position INTEGER NOT NULL UNIQUE CHECK (position >= 0)
) STRICT;

CREATE TABLE tag_assignments (
    package_id TEXT NOT NULL REFERENCES tag_bindings(package_id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) DEFERRABLE INITIALLY DEFERRED,
    position INTEGER NOT NULL CHECK (position >= 0),
    PRIMARY KEY (package_id, tag_id),
    UNIQUE (package_id, position)
) STRICT;
CREATE INDEX tag_assignments_by_tag ON tag_assignments (tag_id);

CREATE TABLE diagnostic_suppressions (
    id INTEGER PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    position INTEGER NOT NULL UNIQUE CHECK (position >= 0),
    code TEXT NOT NULL,
    game_version TEXT
) STRICT;

CREATE TABLE suppression_params (
    suppression_id INTEGER NOT NULL REFERENCES diagnostic_suppressions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (suppression_id, name)
) STRICT;

-- Subjects are the exact sorted sets encoded in the diagnostic key. They can
-- include loading IDs or sources that no longer exist in the current catalog.
CREATE TABLE suppression_packages (
    suppression_id INTEGER NOT NULL REFERENCES diagnostic_suppressions(id) ON DELETE CASCADE,
    package_id TEXT NOT NULL,
    PRIMARY KEY (suppression_id, package_id)
) STRICT;

CREATE TABLE suppression_sources (
    suppression_id INTEGER NOT NULL REFERENCES diagnostic_suppressions(id) ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    PRIMARY KEY (suppression_id, source_key)
) STRICT;

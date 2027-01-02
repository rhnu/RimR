CREATE TABLE IF NOT EXISTS launches (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    started_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS roots (
    id INTEGER PRIMARY KEY,
    origin TEXT NOT NULL CHECK (origin IN ('local', 'workshop')),
    path TEXT NOT NULL,
    observed_at INTEGER NOT NULL,
    UNIQUE (origin, path)
) STRICT;

-- Unchanged installations share the root observation time. An unreadable
-- installation retains its own last successful observation until recovered.
CREATE TABLE IF NOT EXISTS installations (
    root_id INTEGER NOT NULL REFERENCES roots(id),
    source_key TEXT NOT NULL,
    package_id TEXT NOT NULL,
    name TEXT,
    version TEXT,
    updated_at INTEGER,
    kind TEXT NOT NULL CHECK (kind IN ('baseline', 'added', 'updated', 'removed')),
    lower_bound INTEGER,
    detected_at INTEGER NOT NULL,
    last_good_at INTEGER,
    PRIMARY KEY (root_id, source_key),
    CHECK ((version IS NULL) = (kind = 'removed'))
) STRICT, WITHOUT ROWID;

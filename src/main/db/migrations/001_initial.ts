import type { Database } from 'sql.js';

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS stickers (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    file_path       TEXT NOT NULL UNIQUE,
    original_name   TEXT,
    format          TEXT NOT NULL,
    width           INTEGER NOT NULL,
    height          INTEGER NOT NULL,
    is_animated     INTEGER NOT NULL DEFAULT 0,
    frame_count     INTEGER NOT NULL DEFAULT 1,
    duration_ms     INTEGER,
    file_size       INTEGER NOT NULL,
    thumbnail_path  TEXT NOT NULL,
    source_platform TEXT,
    file_hash       TEXT NOT NULL,
    metadata_json   TEXT DEFAULT '{}',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stickers_format ON stickers(format);
CREATE INDEX IF NOT EXISTS idx_stickers_animated ON stickers(is_animated);
CREATE INDEX IF NOT EXISTS idx_stickers_platform ON stickers(source_platform);
CREATE INDEX IF NOT EXISTS idx_stickers_hash ON stickers(file_hash);
CREATE INDEX IF NOT EXISTS idx_stickers_created ON stickers(created_at);
CREATE INDEX IF NOT EXISTS idx_stickers_name ON stickers(name);

CREATE TABLE IF NOT EXISTS collections (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL,
    description     TEXT DEFAULT '',
    icon_sticker_id TEXT,
    parent_id       TEXT,
    sort_order      INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (parent_id) REFERENCES collections(id) ON DELETE CASCADE,
    FOREIGN KEY (icon_sticker_id) REFERENCES stickers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_collections_parent ON collections(parent_id);
CREATE INDEX IF NOT EXISTS idx_collections_sort ON collections(sort_order);

CREATE TABLE IF NOT EXISTS sticker_collections (
    sticker_id      TEXT NOT NULL,
    collection_id   TEXT NOT NULL,
    sort_order      INTEGER NOT NULL DEFAULT 0,
    added_at        TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (sticker_id, collection_id),
    FOREIGN KEY (sticker_id) REFERENCES stickers(id) ON DELETE CASCADE,
    FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sc_collection ON sticker_collections(collection_id);

CREATE TABLE IF NOT EXISTS tags (
    id              TEXT PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color           TEXT DEFAULT '#1677ff',
    created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sticker_tags (
    sticker_id      TEXT NOT NULL,
    tag_id          TEXT NOT NULL,
    PRIMARY KEY (sticker_id, tag_id),
    FOREIGN KEY (sticker_id) REFERENCES stickers(id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_st_tag ON sticker_tags(tag_id);

CREATE TABLE IF NOT EXISTS conversion_history (
    id              TEXT PRIMARY KEY,
    sticker_id      TEXT,
    source_format   TEXT NOT NULL,
    target_format   TEXT NOT NULL,
    source_path     TEXT NOT NULL,
    result_path     TEXT,
    status          TEXT NOT NULL DEFAULT 'pending',
    error_message   TEXT,
    file_size_before INTEGER,
    file_size_after  INTEGER,
    conversion_time_ms INTEGER,
    options_json    TEXT DEFAULT '{}',
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (sticker_id) REFERENCES stickers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_conv_sticker ON conversion_history(sticker_id);
CREATE INDEX IF NOT EXISTS idx_conv_status ON conversion_history(status);

CREATE TABLE IF NOT EXISTS settings (
    key             TEXT PRIMARY KEY,
    value           TEXT NOT NULL,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('settings', '{}');
`;

let migrationApplied = false;

export function runMigrations(db: Database): void {
  if (migrationApplied) return;

  try {
    db.exec(MIGRATION_SQL);
    migrationApplied = true;
    console.log('[db] Migration 001_initial applied successfully');
  } catch (err) {
    console.error('[db] Migration failed:', err);
    throw err;
  }
}

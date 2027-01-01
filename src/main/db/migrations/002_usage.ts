import type { Database } from 'sql.js';

/** Adds usage tracking columns (idempotent for existing databases). */
export function runUsageMigration(db: Database): void {
  try {
    const stmt = db.prepare('PRAGMA table_info(stickers)');
    const columns = new Set<string>();
    while (stmt.step()) {
      const row = stmt.getAsObject() as { name?: string };
      if (row.name) columns.add(row.name);
    }
    stmt.free();

    if (!columns.has('usage_count')) {
      db.exec('ALTER TABLE stickers ADD COLUMN usage_count INTEGER NOT NULL DEFAULT 0');
    }
    if (!columns.has('last_used_at')) {
      db.exec('ALTER TABLE stickers ADD COLUMN last_used_at TEXT');
    }
    db.exec('CREATE INDEX IF NOT EXISTS idx_stickers_usage ON stickers(usage_count DESC, last_used_at DESC)');
    console.log('[db] Migration 002_usage applied successfully');
  } catch (err) {
    console.error('[db] Usage migration failed:', err);
    throw err;
  }
}

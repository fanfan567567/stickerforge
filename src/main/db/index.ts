import initSqlJs, { type Database } from 'sql.js';
import { app } from 'electron';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'fs';
import { runMigrations } from './migrations/001_initial';
import { runUsageMigration } from './migrations/002_usage';

let db: Database | null = null;

function getDbDir(): string {
  return join(app.getPath('userData'), 'stickerforge');
}

function getDbPath(): string {
  return join(getDbDir(), 'stickers.db');
}

export async function getDb(): Promise<Database> {
  if (db) return db;

  const dbDir = getDbDir();
  if (!existsSync(dbDir)) {
    mkdirSync(dbDir, { recursive: true });
  }

  const SQL = await initSqlJs();
  const dbPath = getDbPath();

  let instance: Database;
  if (existsSync(dbPath)) {
    try {
      const buffer = readFileSync(dbPath);
      instance = new SQL.Database(buffer);
    } catch (err) {
      console.error('[db] Failed to load database, starting fresh:', err);
      instance = new SQL.Database();
    }
  } else {
    instance = new SQL.Database();
  }

  instance.run('PRAGMA foreign_keys=ON');
  runMigrations(instance);
  runUsageMigration(instance);
  db = instance;
  return instance;
}

let dirty = false;

/** Persist the in-memory sql.js database to disk (atomic write). */
export function saveDb(): void {
  if (!db) return;
  try {
    const data = db.export();
    const dbPath = getDbPath();
    const tmpPath = dbPath + '.tmp';
    writeFileSync(tmpPath, Buffer.from(data));
    try {
      renameSync(tmpPath, dbPath);
    } catch {
      // Windows may fail to rename over an existing file
      try { unlinkSync(dbPath); } catch { /* ignore */ }
      renameSync(tmpPath, dbPath);
    }
    dirty = false;
  } catch (err) {
    console.error('[db] saveDb failed:', err);
  }
}

export function markDirty(): void {
  dirty = true;
}

export function closeDb(): void {
  if (db) {
    saveDb();
    db.close();
    db = null;
  }
}

let saveInterval: ReturnType<typeof setInterval> | null = null;

export function startAutoSave(): void {
  if (saveInterval) return;
  saveInterval = setInterval(() => {
    if (dirty) saveDb();
  }, 15_000);
}

export function stopAutoSave(): void {
  if (saveInterval) {
    clearInterval(saveInterval);
    saveInterval = null;
  }
}

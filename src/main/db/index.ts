import initSqlJs, { type Database } from 'sql.js';
import { app } from 'electron';
import { join } from 'path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { runMigrations } from './migrations/001_initial';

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

  if (existsSync(dbPath)) {
    const buffer = readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA journal_mode=WAL');
  db.run('PRAGMA foreign_keys=ON');

  runMigrations(db);

  return db;
}

export function saveDb(): void {
  if (!db) return;
  const data = db.export();
  writeFileSync(getDbPath(), Buffer.from(data));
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
    try { saveDb(); } catch {}
  }, 30_000);
}

export function stopAutoSave(): void {
  if (saveInterval) {
    clearInterval(saveInterval);
    saveInterval = null;
  }
}

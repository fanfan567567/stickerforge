import { app } from 'electron';
import { join } from 'path';
import { existsSync, mkdirSync } from 'fs';

let _paths: Record<string, string> | null = null;

function getPaths() {
  if (!_paths) {
    const base = join(app.getPath('userData'), 'stickerforge');
    _paths = {
      base,
      db: join(base, 'stickers.db'),
      files: join(base, 'files'),
      thumbnails: join(base, 'thumbnails'),
      exports: join(base, 'exports'),
      temp: join(base, 'temp'),
    };
  }
  return _paths;
}

export const PATHS = new Proxy({} as Record<string, string>, {
  get(_target, prop: string) {
    return getPaths()[prop];
  },
  ownKeys() { return Reflect.ownKeys(getPaths()); },
  getOwnPropertyDescriptor(_target, prop) {
    return { configurable: true, enumerable: true, value: getPaths()[prop as string] };
  },
});

export function ensureDirs(): void {
  const paths = getPaths();
  for (const key of Object.keys(paths)) {
    if (key === 'db') continue;
    const dir = paths[key];
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
  }
}

export function getStickerDir(id: string): string {
  const filesDir = getPaths().files;
  const prefix = id.slice(0, 2);
  const dir = join(filesDir, prefix);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

export function getThumbnailDir(id: string): string {
  const thumbDir = getPaths().thumbnails;
  const prefix = id.slice(0, 2);
  const dir = join(thumbDir, prefix);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { sanitizeExportDir } from '../src/main/utils/export-dir';

describe('export dir sanitising', () => {
  let base: string;
  let exportsRoot: string;
  let customDir: string;

  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'sf-exportdir-'));
    exportsRoot = join(base, 'exports');
    customDir = join(base, 'my-exports');
    mkdirSync(join(exportsRoot, '通用原图'), { recursive: true });
    mkdirSync(customDir, { recursive: true });
  });

  afterAll(() => {
    try { rmSync(base, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('clears the exports root and its subfolders so per-preset subfolders are used', () => {
    expect(sanitizeExportDir(exportsRoot, exportsRoot)).toBe('');
    expect(sanitizeExportDir(join(exportsRoot, '通用原图'), exportsRoot)).toBe('');
    expect(sanitizeExportDir(exportsRoot + '\\', exportsRoot)).toBe('');
  });

  it('clears empty or missing directories', () => {
    expect(sanitizeExportDir('', exportsRoot)).toBe('');
    expect(sanitizeExportDir(undefined, exportsRoot)).toBe('');
    expect(sanitizeExportDir(join(base, 'does-not-exist'), exportsRoot)).toBe('');
  });

  it('keeps a valid user-chosen custom directory', () => {
    expect(sanitizeExportDir(customDir, exportsRoot)).toBe(customDir);
  });
});

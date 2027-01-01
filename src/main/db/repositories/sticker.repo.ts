import type { Database } from 'sql.js';
import { v7 as uuidv7 } from 'uuid';
import type { Sticker, CreateStickerDTO, UpdateStickerDTO, PaginationOpts, FilterOpts, PaginatedResult } from '@shared/types/sticker';

export class StickerRepository {
  constructor(private db: Database) {}

  findById(id: string): Sticker | null {
    const stmt = this.db.prepare('SELECT * FROM stickers WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  findByIds(ids: string[]): Sticker[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(',');
    const stmt = this.db.prepare(`SELECT * FROM stickers WHERE id IN (${placeholders})`);
    stmt.bind(ids);
    const results: Sticker[] = [];
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  findAll(opts: PaginationOpts & FilterOpts): PaginatedResult<Sticker> {
    const { where, params } = this.buildWhere(opts);
    const countStmt = this.db.prepare(`SELECT COUNT(*) as cnt FROM stickers ${where}`);
    countStmt.bind(params);
    countStmt.step();
    const total = countStmt.getAsObject().cnt as number;
    countStmt.free();

    const limit = Math.max(1, Math.min(1000, opts.limit || 100));
    const offset = Math.max(0, opts.offset || 0);
    const dataStmt = this.db.prepare(
      `SELECT * FROM stickers ${where} ${this.buildOrderBy(opts.sortBy)} LIMIT ? OFFSET ?`,
    );
    dataStmt.bind([...params, limit, offset]);
    const items: Sticker[] = [];
    while (dataStmt.step()) {
      items.push(this.mapRow(dataStmt.getAsObject() as Record<string, unknown>));
    }
    dataStmt.free();

    return { items, total };
  }

  search(query: string, opts?: FilterOpts & { limit?: number }): Sticker[] {
    const searchTerm = `%${query}%`;
    const { where, params } = this.buildWhere(opts || {});
    const searchClause = '(name LIKE ? OR original_name LIKE ? OR metadata_json LIKE ?)';
    const fullWhere = where ? `${where} AND ${searchClause}` : `WHERE ${searchClause}`;
    const limit = Math.max(1, Math.min(1000, opts?.limit || 500));

    const stmt = this.db.prepare(
      `SELECT * FROM stickers ${fullWhere} ${this.buildOrderBy(opts?.sortBy)} LIMIT ${limit}`,
    );
    stmt.bind([...params, searchTerm, searchTerm, searchTerm]);
    const results: Sticker[] = [];
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  findByCollection(collectionId: string): Sticker[] {
    return this.findAll({ offset: 0, limit: 10000, collectionId }).items;
  }

  findByTag(tagId: string): Sticker[] {
    return this.findAll({ offset: 0, limit: 10000, tagId }).items;
  }

  findByHash(hash: string): Sticker | null {
    const stmt = this.db.prepare('SELECT * FROM stickers WHERE file_hash = ? LIMIT 1');
    stmt.bind([hash]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  create(data: CreateStickerDTO & { id?: string }): Sticker {
    const id = data.id || uuidv7();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO stickers (id, name, file_path, original_name, format, width, height,
        is_animated, frame_count, duration_ms, file_size, thumbnail_path,
        source_platform, file_hash, metadata_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id, data.name, data.filePath, data.originalName || null, data.format,
        data.width, data.height, data.isAnimated ? 1 : 0, data.frameCount,
        data.durationMs || null, data.fileSize, data.thumbnailPath,
        data.sourcePlatform || null, data.fileHash, data.metadataJson || '{}',
        now, now,
      ],
    );
    return this.findById(id)!;
  }

  update(id: string, data: UpdateStickerDTO): Sticker | null {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (data.name !== undefined) { sets.push('name = ?'); params.push(data.name); }
    if (data.metadataJson !== undefined) { sets.push('metadata_json = ?'); params.push(data.metadataJson); }

    if (sets.length === 0) return this.findById(id);

    sets.push("updated_at = datetime('now')");
    params.push(id);

    this.db.run(`UPDATE stickers SET ${sets.join(', ')} WHERE id = ?`, params);
    return this.findById(id);
  }

  delete(id: string): void {
    this.db.run('DELETE FROM stickers WHERE id = ?', [id]);
  }

  deleteMany(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    this.db.run(`DELETE FROM stickers WHERE id IN (${placeholders})`, ids);
  }

  /** Increments usage_count and updates last_used_at for the given stickers. */
  incrementUsage(ids: string[]): void {
    if (ids.length === 0) return;
    const placeholders = ids.map(() => '?').join(',');
    const now = new Date().toISOString();
    this.db.run(
      `UPDATE stickers SET usage_count = usage_count + 1, last_used_at = ?, updated_at = datetime('now') WHERE id IN (${placeholders})`,
      [now, ...ids],
    );
  }

  private buildOrderBy(sortBy?: string): string {
    switch (sortBy) {
      case 'recent':
        return 'ORDER BY created_at DESC, id DESC';
      case 'oldest':
        return 'ORDER BY created_at ASC, id ASC';
      case 'name':
        return 'ORDER BY name COLLATE NOCASE ASC, id ASC';
      case 'size':
        return 'ORDER BY file_size DESC, id DESC';
      case 'usage':
      default:
        // Default: most-used stickers first, then most recently used / newest
        return 'ORDER BY usage_count DESC, last_used_at DESC, created_at DESC, id DESC';
    }
  }

  count(opts?: FilterOpts): number {
    const { where, params } = this.buildWhere(opts || {});
    const stmt = this.db.prepare(`SELECT COUNT(*) as cnt FROM stickers ${where}`);
    stmt.bind(params);
    stmt.step();
    const result = stmt.getAsObject().cnt as number;
    stmt.free();
    return result;
  }

  getStats(): { total: number; totalSize: number; animated: number; byFormat: Record<string, number> } {
    const totalStmt = this.db.prepare(
      'SELECT COUNT(*) as cnt, COALESCE(SUM(file_size), 0) as size, COALESCE(SUM(is_animated), 0) as anim FROM stickers',
    );
    totalStmt.step();
    const row = totalStmt.getAsObject() as { cnt: number; size: number; anim: number };
    totalStmt.free();

    const formatStmt = this.db.prepare('SELECT format, COUNT(*) as cnt FROM stickers GROUP BY format');
    const byFormat: Record<string, number> = {};
    while (formatStmt.step()) {
      const f = formatStmt.getAsObject() as { format: string; cnt: number };
      byFormat[f.format] = f.cnt;
    }
    formatStmt.free();

    return { total: row.cnt, totalSize: row.size || 0, animated: row.anim || 0, byFormat };
  }

  private buildWhere(opts: FilterOpts): { where: string; params: unknown[] } {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (opts.format === 'jpg') {
      clauses.push("(format = 'jpg' OR format = 'jpeg')");
    } else if (opts.format) {
      clauses.push('format = ?'); params.push(opts.format);
    }
    if (opts.isAnimated !== undefined) { clauses.push('is_animated = ?'); params.push(opts.isAnimated ? 1 : 0); }
    if (opts.sourcePlatform) { clauses.push('source_platform = ?'); params.push(opts.sourcePlatform); }
    if (opts.collectionId) {
      clauses.push('id IN (SELECT sticker_id FROM sticker_collections WHERE collection_id = ?)');
      params.push(opts.collectionId);
    }
    if (opts.tagId) {
      clauses.push('id IN (SELECT sticker_id FROM sticker_tags WHERE tag_id = ?)');
      params.push(opts.tagId);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    return { where, params };
  }

  private mapRow(row: Record<string, unknown>): Sticker {
    return {
      id: row.id as string,
      name: row.name as string,
      filePath: row.file_path as string,
      originalName: row.original_name as string | null,
      format: row.format as Sticker['format'],
      width: row.width as number,
      height: row.height as number,
      isAnimated: (row.is_animated as number) === 1,
      frameCount: row.frame_count as number,
      durationMs: row.duration_ms as number | null,
      fileSize: row.file_size as number,
      thumbnailPath: row.thumbnail_path as string,
      sourcePlatform: row.source_platform as Sticker['sourcePlatform'],
      fileHash: row.file_hash as string,
      metadataJson: row.metadata_json as string,
      usageCount: Number(row.usage_count ?? 0),
      lastUsedAt: (row.last_used_at as string | null) ?? null,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}

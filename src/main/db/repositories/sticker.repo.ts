import type { Database } from 'sql.js';
import { v7 as uuidv7 } from 'uuid';
import type { Sticker, CreateStickerDTO, UpdateStickerDTO, PaginationOpts, FilterOpts, PaginatedResult } from '@shared/types/sticker';

export class StickerRepository {
  constructor(private db: Database) {}

  findById(id: string): Sticker | null {
    const stmt = this.db.prepare('SELECT * FROM stickers WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return this.mapRow(row as Record<string, unknown>);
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

    const dataStmt = this.db.prepare(
      `SELECT * FROM stickers ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    );
    dataStmt.bind([...params, opts.limit, opts.offset]);
    const items: Sticker[] = [];
    while (dataStmt.step()) {
      items.push(this.mapRow(dataStmt.getAsObject() as Record<string, unknown>));
    }
    dataStmt.free();

    return { items, total };
  }

  search(query: string, opts?: FilterOpts): Sticker[] {
    const searchTerm = `%${query}%`;
    const { where, params } = this.buildWhere(opts || {});
    const searchWhere = where
      ? `${where} AND (name LIKE ? OR original_name LIKE ? OR metadata_json LIKE ?)`
      : 'WHERE (name LIKE ? OR original_name LIKE ? OR metadata_json LIKE ?)';

    const stmt = this.db.prepare(
      `SELECT * FROM stickers ${searchWhere} ORDER BY created_at DESC LIMIT 100`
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
    const stmt = this.db.prepare(`
      SELECT s.* FROM stickers s
      JOIN sticker_collections sc ON s.id = sc.sticker_id
      WHERE sc.collection_id = ?
      ORDER BY sc.sort_order, s.created_at DESC
    `);
    stmt.bind([collectionId]);
    const results: Sticker[] = [];
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  findByTag(tagId: string): Sticker[] {
    const stmt = this.db.prepare(`
      SELECT s.* FROM stickers s
      JOIN sticker_tags st ON s.id = st.sticker_id
      WHERE st.tag_id = ?
      ORDER BY s.created_at DESC
    `);
    stmt.bind([tagId]);
    const results: Sticker[] = [];
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  findByHash(hash: string): Sticker | null {
    const stmt = this.db.prepare('SELECT * FROM stickers WHERE file_hash = ? LIMIT 1');
    stmt.bind([hash]);
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return this.mapRow(row as Record<string, unknown>);
    }
    stmt.free();
    return null;
  }

  create(data: CreateStickerDTO): Sticker {
    const id = uuidv7();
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
      ]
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

  count(opts?: FilterOpts): number {
    const { where, params } = this.buildWhere(opts || {});
    const stmt = this.db.prepare(`SELECT COUNT(*) as cnt FROM stickers ${where}`);
    stmt.bind(params);
    stmt.step();
    const result = stmt.getAsObject().cnt as number;
    stmt.free();
    return result;
  }

  getStats(): { total: number; totalSize: number; byFormat: Record<string, number> } {
    const totalStmt = this.db.prepare('SELECT COUNT(*) as cnt, SUM(file_size) as size FROM stickers');
    totalStmt.step();
    const row = totalStmt.getAsObject() as { cnt: number; size: number };
    totalStmt.free();

    const formatStmt = this.db.prepare('SELECT format, COUNT(*) as cnt FROM stickers GROUP BY format');
    const byFormat: Record<string, number> = {};
    while (formatStmt.step()) {
      const f = formatStmt.getAsObject() as { format: string; cnt: number };
      byFormat[f.format] = f.cnt;
    }
    formatStmt.free();

    return { total: row.cnt, totalSize: row.size || 0, byFormat };
  }

  private buildWhere(opts: FilterOpts): { where: string; params: unknown[] } {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (opts.format) { clauses.push('format = ?'); params.push(opts.format); }
    if (opts.isAnimated !== undefined) { clauses.push('is_animated = ?'); params.push(opts.isAnimated ? 1 : 0); }
    if (opts.sourcePlatform) { clauses.push('source_platform = ?'); params.push(opts.sourcePlatform); }
    if (opts.dateFrom) { clauses.push('created_at >= ?'); params.push(opts.dateFrom); }
    if (opts.dateTo) { clauses.push('created_at <= ?'); params.push(opts.dateTo); }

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
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}

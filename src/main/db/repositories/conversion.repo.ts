import type { Database } from 'sql.js';
import { v7 as uuidv7 } from 'uuid';
import type { ConversionResult, ConversionStatus } from '@shared/types/conversion';
import type { PaginationOpts, PaginatedResult } from '@shared/types/sticker';

export class ConversionRepository {
  constructor(private db: Database) {}

  findById(id: string): ConversionResult | null {
    const stmt = this.db.prepare('SELECT * FROM conversion_history WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  findAll(opts: PaginationOpts): PaginatedResult<ConversionResult> {
    const cntStmt = this.db.prepare('SELECT COUNT(*) as cnt FROM conversion_history');
    cntStmt.step();
    const total = cntStmt.getAsObject().cnt as number;
    cntStmt.free();

    const stmt = this.db.prepare(
      'SELECT * FROM conversion_history ORDER BY created_at DESC LIMIT ? OFFSET ?'
    );
    stmt.bind([opts.limit, opts.offset]);
    const items: ConversionResult[] = [];
    while (stmt.step()) {
      items.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return { items, total };
  }

  create(data: {
    stickerId: string;
    sourceFormat: string;
    targetFormat: string;
    sourcePath: string;
    optionsJson: string;
  }): ConversionResult {
    const id = uuidv7();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO conversion_history (id, sticker_id, source_format, target_format, source_path, status, options_json, created_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      [id, data.stickerId, data.sourceFormat, data.targetFormat, data.sourcePath, data.optionsJson, now]
    );
    return this.findById(id)!;
  }

  updateStatus(id: string, updates: {
    status?: ConversionStatus;
    resultPath?: string;
    errorMessage?: string;
    fileSizeBefore?: number;
    fileSizeAfter?: number;
    conversionTimeMs?: number;
  }): void {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (updates.status !== undefined) { sets.push('status = ?'); params.push(updates.status); }
    if (updates.resultPath !== undefined) { sets.push('result_path = ?'); params.push(updates.resultPath); }
    if (updates.errorMessage !== undefined) { sets.push('error_message = ?'); params.push(updates.errorMessage); }
    if (updates.fileSizeBefore !== undefined) { sets.push('file_size_before = ?'); params.push(updates.fileSizeBefore); }
    if (updates.fileSizeAfter !== undefined) { sets.push('file_size_after = ?'); params.push(updates.fileSizeAfter); }
    if (updates.conversionTimeMs !== undefined) { sets.push('conversion_time_ms = ?'); params.push(updates.conversionTimeMs); }
    if (sets.length === 0) return;

    params.push(id);
    this.db.run(`UPDATE conversion_history SET ${sets.join(', ')} WHERE id = ?`, params);
  }

  private mapRow(row: Record<string, unknown>): ConversionResult {
    return {
      id: row.id as string,
      stickerId: row.sticker_id as string,
      sourceFormat: row.source_format as ConversionResult['sourceFormat'],
      targetFormat: row.target_format as ConversionResult['targetFormat'],
      sourcePath: row.source_path as string,
      resultPath: row.result_path as string | null,
      status: row.status as ConversionStatus,
      errorMessage: row.error_message as string | null,
      fileSizeBefore: row.file_size_before as number | null,
      fileSizeAfter: row.file_size_after as number | null,
      conversionTimeMs: row.conversion_time_ms as number | null,
      optionsJson: row.options_json as string,
      createdAt: row.created_at as string,
    };
  }
}

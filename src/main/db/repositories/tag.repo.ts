import type { Database } from 'sql.js';
import { v7 as uuidv7 } from 'uuid';
import type { Tag, CreateTagDTO } from '@shared/types/tag';

export class TagRepository {
  constructor(private db: Database) {}

  findAll(): Tag[] {
    const results: Tag[] = [];
    const stmt = this.db.prepare('SELECT * FROM tags ORDER BY name');
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  findById(id: string): Tag | null {
    const stmt = this.db.prepare('SELECT * FROM tags WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  findByName(name: string): Tag | null {
    const stmt = this.db.prepare('SELECT * FROM tags WHERE name = ? COLLATE NOCASE');
    stmt.bind([name]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  create(data: CreateTagDTO): Tag {
    const id = uuidv7();
    const now = new Date().toISOString();
    this.db.run(
      'INSERT INTO tags (id, name, color, created_at) VALUES (?, ?, ?, ?)',
      [id, data.name, data.color || '#1677ff', now]
    );
    return this.findById(id)!;
  }

  delete(id: string): void {
    this.db.run('DELETE FROM sticker_tags WHERE tag_id = ?', [id]);
    this.db.run('DELETE FROM tags WHERE id = ?', [id]);
  }

  setForSticker(stickerId: string, tagIds: string[]): void {
    this.db.run('DELETE FROM sticker_tags WHERE sticker_id = ?', [stickerId]);
    const stmt = this.db.prepare('INSERT OR IGNORE INTO sticker_tags (sticker_id, tag_id) VALUES (?, ?)');
    for (const tagId of tagIds) {
      stmt.bind([stickerId, tagId]);
      stmt.step();
      stmt.reset();
    }
    stmt.free();
  }

  getForSticker(stickerId: string): Tag[] {
    const results: Tag[] = [];
    const stmt = this.db.prepare(`
      SELECT t.* FROM tags t
      JOIN sticker_tags st ON t.id = st.tag_id
      WHERE st.sticker_id = ?
    `);
    stmt.bind([stickerId]);
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  private mapRow(row: Record<string, unknown>): Tag {
    return {
      id: row.id as string,
      name: row.name as string,
      color: row.color as string,
      createdAt: row.created_at as string,
    };
  }
}

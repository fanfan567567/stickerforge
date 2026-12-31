import type { Database } from 'sql.js';
import { v7 as uuidv7 } from 'uuid';
import type { Collection, CreateCollectionDTO, UpdateCollectionDTO, CollectionTreeNode } from '@shared/types/collection';

export class CollectionRepository {
  constructor(private db: Database) {}

  findById(id: string): Collection | null {
    const stmt = this.db.prepare('SELECT * FROM collections WHERE id = ?');
    stmt.bind([id]);
    if (stmt.step()) {
      const row = this.mapRow(stmt.getAsObject() as Record<string, unknown>);
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  }

  findAll(): Collection[] {
    const results: Collection[] = [];
    const stmt = this.db.prepare('SELECT * FROM collections ORDER BY sort_order, created_at');
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  getTree(): CollectionTreeNode[] {
    const all = this.findAll();
    const map = new Map<string, CollectionTreeNode>();
    const roots: CollectionTreeNode[] = [];

    for (const c of all) {
      const countStmt = this.db.prepare('SELECT COUNT(*) as cnt FROM sticker_collections WHERE collection_id = ?');
      countStmt.bind([c.id]);
      countStmt.step();
      const stickerCount = countStmt.getAsObject().cnt as number;
      countStmt.free();

      map.set(c.id, { ...c, children: [], stickerCount });
    }

    for (const node of map.values()) {
      if (node.parentId && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  getChildren(parentId: string): Collection[] {
    const stmt = this.db.prepare('SELECT * FROM collections WHERE parent_id = ? ORDER BY sort_order');
    stmt.bind([parentId]);
    const results: Collection[] = [];
    while (stmt.step()) {
      results.push(this.mapRow(stmt.getAsObject() as Record<string, unknown>));
    }
    stmt.free();
    return results;
  }

  create(data: CreateCollectionDTO): Collection {
    const id = uuidv7();
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO collections (id, name, description, icon_sticker_id, parent_id, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, data.name, data.description || '', data.iconStickerId || null,
        data.parentId || null, data.sortOrder || 0, now, now]
    );
    return this.findById(id)!;
  }

  update(id: string, data: UpdateCollectionDTO): Collection | null {
    const sets: string[] = [];
    const params: unknown[] = [];
    if (data.name !== undefined) { sets.push('name = ?'); params.push(data.name); }
    if (data.description !== undefined) { sets.push('description = ?'); params.push(data.description); }
    if (data.iconStickerId !== undefined) { sets.push('icon_sticker_id = ?'); params.push(data.iconStickerId); }
    if (data.sortOrder !== undefined) { sets.push('sort_order = ?'); params.push(data.sortOrder); }
    if (data.parentId !== undefined) { sets.push('parent_id = ?'); params.push(data.parentId); }
    if (sets.length === 0) return this.findById(id);

    sets.push("updated_at = datetime('now')");
    params.push(id);
    this.db.run(`UPDATE collections SET ${sets.join(', ')} WHERE id = ?`, params);
    return this.findById(id);
  }

  /** Collects a collection and all of its descendants. */
  private collectDescendants(id: string, acc: string[]): void {
    const stmt = this.db.prepare('SELECT id FROM collections WHERE parent_id = ?');
    stmt.bind([id]);
    while (stmt.step()) {
      const childId = stmt.getAsObject().id as string;
      if (!acc.includes(childId)) {
        acc.push(childId);
        this.collectDescendants(childId, acc);
      }
    }
    stmt.free();
  }

  delete(id: string): void {
    const ids = [id];
    this.collectDescendants(id, ids);
    for (const cid of ids) {
      this.db.run('DELETE FROM sticker_collections WHERE collection_id = ?', [cid]);
      this.db.run('DELETE FROM collections WHERE id = ?', [cid]);
    }
  }

  getStickerCollectionIds(stickerId: string): string[] {
    const stmt = this.db.prepare('SELECT collection_id FROM sticker_collections WHERE sticker_id = ?');
    stmt.bind([stickerId]);
    const ids: string[] = [];
    while (stmt.step()) ids.push(stmt.getAsObject().collection_id as string);
    stmt.free();
    return ids;
  }

  getStickerIds(collectionId: string): string[] {
    const stmt = this.db.prepare('SELECT sticker_id FROM sticker_collections WHERE collection_id = ?');
    stmt.bind([collectionId]);
    const ids: string[] = [];
    while (stmt.step()) ids.push(stmt.getAsObject().sticker_id as string);
    stmt.free();
    return ids;
  }

  addStickers(stickerIds: string[], collectionId: string): void {
    const now = new Date().toISOString();
    const insertStmt = this.db.prepare(
      'INSERT OR IGNORE INTO sticker_collections (sticker_id, collection_id, added_at) VALUES (?, ?, ?)'
    );
    for (const sid of stickerIds) {
      insertStmt.bind([sid, collectionId, now]);
      insertStmt.step();
      insertStmt.reset();
    }
    insertStmt.free();
  }

  removeStickers(stickerIds: string[], collectionId: string): void {
    if (stickerIds.length === 0) return;
    const placeholders = stickerIds.map(() => '?').join(',');
    this.db.run(
      `DELETE FROM sticker_collections WHERE collection_id = ? AND sticker_id IN (${placeholders})`,
      [collectionId, ...stickerIds]
    );
  }

  private mapRow(row: Record<string, unknown>): Collection {
    return {
      id: row.id as string,
      name: row.name as string,
      description: row.description as string,
      iconStickerId: row.icon_sticker_id as string | null,
      parentId: row.parent_id as string | null,
      sortOrder: row.sort_order as number,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }
}

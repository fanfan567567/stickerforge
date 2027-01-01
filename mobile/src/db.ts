export interface MobileSticker {
  id: string;
  name: string;
  blob: Blob;
  thumb: string;
  mime: string;
  size: number;
  animated: boolean;
  usage: number;
  createdAt: number;
  width: number;
  height: number;
}

const DB_NAME = 'stickerforge-mobile';
const DB_VERSION = 1;
const STORE = 'stickers';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
        store.createIndex('usage', 'usage');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('无法打开本地数据库'));
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('数据库操作失败'));
    tx.onabort = () => reject(tx.error || new Error('数据库操作已取消'));
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('读取失败'));
  });
}

export async function getAllStickers(): Promise<MobileSticker[]> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const items = await reqResult(tx.objectStore(STORE).getAll() as IDBRequest<MobileSticker[]>);
  return items || [];
}

export async function getSticker(id: string): Promise<MobileSticker | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  return await reqResult(tx.objectStore(STORE).get(id) as IDBRequest<MobileSticker | undefined>);
}

export async function putSticker(sticker: MobileSticker): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).put(sticker);
  await txDone(tx);
}

export async function deleteSticker(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).delete(id);
  await txDone(tx);
}

export async function bumpUsage(id: string): Promise<number> {
  const s = await getSticker(id);
  if (!s) return 0;
  s.usage = (s.usage || 0) + 1;
  await putSticker(s);
  return s.usage;
}

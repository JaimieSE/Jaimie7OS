import Dexie, { type EntityTable } from 'dexie';
import type { FsNode } from '../filesystem/tree';

interface KeyValue { key: string; value: unknown }
interface Content { id: string; bytes: Uint8Array }

/** Everything SEVEN OS stores lives in this one IndexedDB database, in this browser only. */
export const db = new Dexie('seven-os') as Dexie & {
  kv: EntityTable<KeyValue, 'key'>;
  nodes: EntityTable<FsNode, 'id'>;
  contents: EntityTable<Content, 'id'>;
};
db.version(1).stores({ kv: 'key' });
// Version 2 (Phase 2): the filesystem. Item records and file bytes are kept apart so listings stay small.
db.version(2).stores({ kv: 'key', nodes: 'id, parentId', contents: 'id' });

export async function readValue(key: string): Promise<unknown> {
  return (await db.kv.get(key))?.value;
}

export async function writeValue(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value });
}

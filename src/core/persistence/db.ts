import Dexie, { type EntityTable } from 'dexie';

interface KeyValue { key: string; value: unknown }

/** Everything SEVEN OS stores lives in this one IndexedDB database, in this browser only. */
export const db = new Dexie('seven-os') as Dexie & { kv: EntityTable<KeyValue, 'key'> };
db.version(1).stores({ kv: 'key' });

export async function readValue(key: string): Promise<unknown> {
  return (await db.kv.get(key))?.value;
}

export async function writeValue(key: string, value: unknown): Promise<void> {
  await db.kv.put({ key, value });
}

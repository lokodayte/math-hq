import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ActivityEvent, Attempt, StudySession } from '../domain/types.ts';

export type OutboxKind = 'attempt' | 'event' | 'session' | 'setting' | 'schedule' | 'evidence' | 'progress' | 'result' | 'message';
export interface OutboxItem { seq?: number; id: string; kind: OutboxKind; data: Record<string, unknown>; tries: number; error: string | null }

interface Schema extends DBSchema {
  attempts: { key: string; value: Attempt };
  events: { key: string; value: ActivityEvent };
  sessions: { key: string; value: StudySession };
  kv: { key: string; value: unknown };
  outbox: { key: number; value: OutboxItem; indexes: { byId: string } };
}
export type Db = IDBPDatabase<Schema>;
export const DB_VERSION = 1;

/** One database per account, so private records of one person are never visible under another sign-in. */
export const databaseName = (account: string) => `math-hq:${account}`;
export function openDatabase(account: string): Promise<Db> {
  return openDB<Schema>(databaseName(account), DB_VERSION, {
    upgrade(db, from) {
      if (from < 1) {
        db.createObjectStore('attempts', { keyPath: 'id' });
        db.createObjectStore('events', { keyPath: 'id' });
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('kv');
        db.createObjectStore('outbox', { keyPath: 'seq', autoIncrement: true }).createIndex('byId', 'id');
      }
    },
    // Another tab is deleting or upgrading: release the connection instead of blocking it.
    blocking(_c, _b, event) { (event.target as IDBDatabase).close(); },
  });
}
export const deleteDatabase = (account: string) => deleteDB(databaseName(account));

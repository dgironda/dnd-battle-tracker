/**
 * The monsters somebody added themselves: from the books they ticked (books.ts)
 * and from their own files and links. Kept in this browser, each book or file
 * whole, and laid over the monsters BattleTracker comes with wherever those are
 * read (the Monster Manager, the stat panels, dmOS's Bestiary).
 *
 * The monsters go in IndexedDB, which has room for them. localStorage keeps
 * only the list of what's there (`moreMonsters`), so every open tab, and dmOS's
 * bridge, hears of a change by the ordinary `storage` event.
 */
import type { StatBlock } from '../utils/statBlocks';
import type { Monster } from '../types/index';
import { booksFor } from './books';

export type Edition = '2014' | '2024';

/** One monster as the lists hold it: the numbers a row needs. */
export type MonsterRow = Pick<
  Monster,
  'name' | 'link' | 'hp' | 'ac' | 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' | 'pp' | 'init'
> & {
  /** Challenge rating as printed: "1/4", "5". */
  cr?: string;
  /** Which book or file it's from. */
  book?: string;
  /** Whose it is and under what license, for one from an open book (books.ts): shown wherever its numbers are. */
  credit?: string;
}

/** One added monster: its row, and its printed block when what it came from had one. */
export interface AddedMonster {
  row: MonsterRow;
  block?: StatBlock;
}

/** What the window lists: one book or file that was added. */
export interface ShelfNote {
  /** Unique within its edition: the book's id, or "file:" and the file's name. */
  id: string;
  edition: Edition;
  name: string;
  /** How many monsters it gave. */
  count: number;
}

export const SHELF_KEY = 'moreMonsters';
const DB_NAME = 'battletracker-monsters';
const STORE = 'shelf';

const keyOf = ({ edition, id }: Pick<ShelfNote, 'edition' | 'id'>) => `${edition}:${id}`;

/* ---------- the list ---------- */

/** The books come first, oldest to newest, then files as they were added: whatever comes later wins a shared name. */
function placeOf({ edition, id }: ShelfNote): number {
  const books = booksFor(edition);
  const at = books.findIndex((b) => b.id === id);
  return at < 0 ? books.length : at;
}

function isNote(value: unknown): value is ShelfNote {
  const n = value as ShelfNote | null;
  return !!n && typeof n.id === 'string' && typeof n.name === 'string' && (n.edition === '2014' || n.edition === '2024');
}

/** Everything added, in the order it's laid down (placeOf). */
export function shelfNotes(): ShelfNote[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(SHELF_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter(isNote) : [];
  } catch {
    return [];
  }
}

/** Whether the window that adds monsters has never been closed here: it opens by itself the first time. */
export const neverAsked = (): boolean => localStorage.getItem(SHELF_KEY) === null;

/** They've seen the window, whatever they did in it. */
export function haveAsked(): void {
  if (neverAsked()) localStorage.setItem(SHELF_KEY, '[]');
}

/* ---------- hearing of changes ---------- */

const listeners = new Set<() => void>();
let version = 0;
const merged = new Map<Edition, Promise<AddedMonster[]>>();

function changed(): void {
  version += 1;
  merged.clear();
  listeners.forEach((hear) => hear());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === SHELF_KEY || e.key === null) changed();
  });
}

/** Hear whenever monsters are added or taken away, here or in another tab. */
export function onShelfChange(hear: () => void): () => void {
  listeners.add(hear);
  return () => void listeners.delete(hear);
}

/** Goes up with every change. */
export const shelfVersion = (): number => version;

/* ---------- the monsters ---------- */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Run `work` on the store, and answer once it's safely down. */
async function inStore(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest[]): Promise<unknown[]> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const requests = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(requests.map((r) => r.result));
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** A book or file, with its monsters, to put on the shelf. */
export type Added = Omit<ShelfNote, 'count'> & { monsters: AddedMonster[] };

/**
 * Put these on the shelf and take those off, in one go. A book or file already
 * there is replaced. Throws, in words for the DM, when this browser won't keep them.
 */
export async function changeShelf(add: Added[], remove: Pick<ShelfNote, 'edition' | 'id'>[]): Promise<void> {
  await inStore('readwrite', (store) => [
    ...remove.map((r) => store.delete(keyOf(r))),
    ...add.map((a) => store.put(a.monsters, keyOf(a))),
  ]).catch(() => {
    throw new Error("This browser won't keep the monsters. A private window, or a full disk, can do that.");
  });
  const gone = new Set([...remove, ...add].map(keyOf));
  const notes = [
    ...shelfNotes().filter((n) => !gone.has(keyOf(n))),
    ...add.map(({ monsters, ...note }) => ({ ...note, count: monsters.length })),
  ].sort((a, b) => placeOf(a) - placeOf(b));
  localStorage.setItem(SHELF_KEY, JSON.stringify(notes));
  changed();
}

async function readShelf(edition: Edition): Promise<AddedMonster[]> {
  const notes = shelfNotes().filter((n) => n.edition === edition);
  if (!notes.length) return [];
  const lots = (await inStore('readonly', (store) => notes.map((n) => store.get(keyOf(n))))) as (AddedMonster[] | undefined)[];
  const byName = new Map<string, AddedMonster>();
  for (const monster of lots.flatMap((lot) => lot ?? [])) byName.set(monster.row.name.toLowerCase(), monster);
  return [...byName.values()];
}

/** An edition's added monsters, one to a name (the last laid down wins). None when this browser won't keep them. */
export function addedMonsters(edition: Edition): Promise<AddedMonster[]> {
  let reading = merged.get(edition);
  if (!reading) {
    reading = readShelf(edition).catch(() => []);
    merged.set(edition, reading);
  }
  return reading;
}

/**
 * Reads the monsters out of a file or a link: an MPMB add-on script, JSON, or
 * a spreadsheet saved as CSV. A link must be to GitHub: that and
 * jsDelivr's copies of it are all this page may fetch from (public/_headers).
 */
import { comesWith } from './bestiary';
import { MONSTER_BOOKS, OPEN_BOOKS, openBookUrl, PACKAGE_URLS } from './books';
import { fromMpmb } from './fromMpmb';
import { fromOpen5e } from './fromOpen5e';
import { fromRecords, recordsIn, rowsIn, type ReadFile } from './fromTable';
import { creaturesIn, partsOf } from './readScript';
import type { Added, Edition } from './shelf';

const RAW = 'https://raw.githubusercontent.com';
const GIST = 'https://gist.githubusercontent.com';
/** Far past any list of monsters, and short of what would hang the page. */
const MAX_BYTES = 30_000_000;

/** Where the file itself is, for a link to it or to the page that shows it; null for a link that isn't one. */
export function rawLink(typed: string): string | null {
  const words = typed.trim();
  const link = /^[a-z]+:\/\//i.test(words) ? words : `https://${words}`;
  if (!URL.canParse(link)) return null;
  const { origin, hostname, pathname } = new URL(link);
  if (origin === RAW || origin === GIST) return `${origin}${pathname}`;
  const parts = pathname.split('/').filter(Boolean);
  if (hostname === 'gist.github.com' && parts.length >= 2) return `${GIST}/${parts[0]}/${parts[1]}/raw`;
  const file = /^(www\.)?github\.com$/.test(hostname) && parts.length > 4 && ['blob', 'raw'].includes(parts[2]);
  return file ? `${RAW}/${[...parts.slice(0, 2), ...parts.slice(3)].join('/')}` : null;
}

/** How long to wait (ms) before each further try, when nobody has answered. */
const TRY_AGAIN_AFTER = [300, 1000, 3000];
/** How long (ms) a host has to start answering before it counts as a refusal. The file itself may take longer. */
const ANSWER_WITHIN = 6000;

/** What a host answered: the file's text, or null with its status when it refused, 0 when it's out of reach or silent. */
async function answerFrom(url: string): Promise<{ status: number; text: string | null }> {
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(), ANSWER_WITHIN);
  try {
    const response = await fetch(url, { signal: slow.signal }).finally(() => clearTimeout(timer));
    return { status: response.status, text: response.ok ? await response.text() : null };
  } catch {
    return { status: 0, text: null };
  }
}

/** The same file, at the same commit, from jsDelivr: a free service that hands out copies of what's on GitHub. */
const copyOf = (url: string) => url.replace(/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\//, 'https://cdn.jsdelivr.net/gh/$1@');

/** One go at a file on GitHub, then at jsDelivr's copy where that's allowed: its text, or what GitHub answered instead. */
async function oneGo(url: string, copy: boolean): Promise<{ status: number; text: string | null }> {
  const { status, text } = await answerFrom(url);
  if (status === 404) throw new Error("There's no file at that link.");
  return { status, text: text ?? (copy ? (await answerFrom(copyOf(url))).text : null) };
}

/**
 * A file on GitHub. When it's busy GitHub refuses files, sometimes for minutes, so a refused one is asked for again
 * after a wait. `copy` asks jsDelivr straight after: for our own books, which are at a fixed commit, never for a DM's link,
 * which is nobody else's business and could be an old copy there.
 */
async function fetched(url: string, { copy = false } = {}): Promise<string> {
  let status = 0;
  for (const wait of [0, ...TRY_AGAIN_AFTER]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    const got = await oneGo(url, copy);
    if (got.text !== null) return got.text;
    status = got.status;
    if (!navigator.onLine) break;
  }
  throw new Error(
    status ? `GitHub wouldn't give the file just now (${status}). Try again in a minute.` : "GitHub couldn't be reached. Check your connection and try again.",
  );
}

/** The file a link leads to. */
export async function fileFrom(typed: string): Promise<File> {
  const url = rawLink(typed);
  if (!url) throw new Error('Only a file on GitHub, or a gist, can be fetched from here. Have it somewhere else? Save it, then pick the file.');
  const text = await fetched(url);
  const last = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
  return new File([text], last === 'raw' ? 'Gist' : last);
}

function read(text: string, edition: Edition, name: string): ReadFile {
  const start = text.trimStart();
  if (/^[[{]/.test(start)) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`${name} looks like JSON, but it's broken partway through.`);
    }
    return fromRecords(recordsIn(json), edition, name);
  }
  if (!/CreatureList/.test(text)) return fromRecords(rowsIn(start), edition, name);
  try {
    const creatures = creaturesIn(text);
    const monsters = creatures.flatMap((c) => fromMpmb(c, edition, name, name) ?? []);
    return { monsters, skipped: creatures.length - monsters.length };
  } catch {
    throw new Error(`${name} looks like an add-on script, but it's broken partway through.`);
  }
}

/** A file's monsters, ready for the shelf. Throws, in words for the DM, when it has none. */
export async function monstersIn(file: File, edition: Edition): Promise<{ added: Added; skipped: number }> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is too big to be a list of monsters.`);
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const { monsters, skipped } = read(text, edition, file.name);
  if (!monsters.length) {
    throw new Error(`There are no monsters in ${file.name}. It needs a name and hit points for each one: an add-on script (.js), JSON, or a spreadsheet saved as CSV with headings like Name, HP, AC, Str, Dex and CR.`);
  }
  return { added: { id: `file:${file.name}`, edition, name: file.name, monsters }, skipped };
}

/** The monsters of the books ticked in the MPMB community's package. */
async function fromPackage(ids: ReadonlySet<string>, edition: Edition): Promise<Added[]> {
  const books = MONSTER_BOOKS[edition].filter((b) => ids.has(b.id));
  if (!books.length) return [];
  const parts = partsOf(await fetched(PACKAGE_URLS[edition], { copy: true }), new Set(books.map((b) => b.file)));
  return books.map(({ id, code, name, file }) => ({
    id,
    edition,
    name,
    monsters: creaturesIn(parts.get(file) ?? '').flatMap((c) => fromMpmb(c, edition, code, name) ?? []),
  }));
}

/** The monsters of the open books ticked, whole. */
async function fromOpenBooks(ids: ReadonlySet<string>, edition: Edition): Promise<Added[]> {
  const books = OPEN_BOOKS.filter((b) => ids.has(b.id));
  if (!books.length) return [];
  // Both editions' names: a book's goblin isn't the 2024 one either.
  const ours = await Promise.all([comesWith('2014'), comesWith('2024')]);
  const taken = new Set(ours.flat().map((m) => m.name.toLowerCase()));
  return Promise.all(
    books.map(async (book) => {
      const json: unknown = JSON.parse(await fetched(openBookUrl(book), { copy: true }));
      return { id: book.id, edition, name: book.name, monsters: fromOpen5e(json, book, edition, taken) };
    }),
  );
}

/** The monsters of these books, fetched from GitHub or its copy. */
export async function monstersOf(ids: ReadonlySet<string>, edition: Edition): Promise<Added[]> {
  return (await Promise.all([fromPackage(ids, edition), fromOpenBooks(ids, edition)])).flat();
}

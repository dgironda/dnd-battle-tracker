/**
 * Reads the monsters out of a file or a link: an MPMB add-on script, JSON, or
 * a spreadsheet saved as CSV. A link must be to GitHub, the only other site
 * this page may fetch from (public/_headers).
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

async function fetched(url: string): Promise<string> {
  const response = await fetch(url).catch(() => null);
  if (!response) throw new Error("GitHub couldn't be reached. Check your connection and try again.");
  if (response.status === 404) throw new Error("There's no file at that link.");
  if (!response.ok) throw new Error(`GitHub wouldn't give the file just now (${response.status}). Try again in a minute.`);
  return response.text();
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
    throw new Error(`${name} looks like an MPMB script, but it's broken partway through.`);
  }
}

/** A file's monsters, ready for the shelf. Throws, in words for the DM, when it has none. */
export async function monstersIn(file: File, edition: Edition): Promise<{ added: Added; skipped: number }> {
  if (file.size > MAX_BYTES) throw new Error(`${file.name} is too big to be a list of monsters.`);
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const { monsters, skipped } = read(text, edition, file.name);
  if (!monsters.length) {
    throw new Error(`There are no monsters in ${file.name}. It needs a name and hit points for each one: an MPMB add-on script, JSON, or a spreadsheet saved as CSV with headings like Name, HP, AC, Str, Dex and CR.`);
  }
  return { added: { id: `file:${file.name}`, edition, name: file.name, monsters }, skipped };
}

/** The monsters of the books ticked in the MPMB community's package. */
async function fromPackage(ids: ReadonlySet<string>, edition: Edition): Promise<Added[]> {
  const books = MONSTER_BOOKS[edition].filter((b) => ids.has(b.id));
  if (!books.length) return [];
  const parts = partsOf(await fetched(PACKAGE_URLS[edition]), new Set(books.map((b) => b.file)));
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
      const json: unknown = JSON.parse(await fetched(openBookUrl(book)));
      return { id: book.id, edition, name: book.name, monsters: fromOpen5e(json, book, edition, taken) };
    }),
  );
}

/** The monsters of these books, fetched from GitHub. */
export async function monstersOf(ids: ReadonlySet<string>, edition: Edition): Promise<Added[]> {
  return (await Promise.all([fromPackage(ids, edition), fromOpenBooks(ids, edition)])).flat();
}

// What the bestiary tools (add-challenge-ratings.mjs, add-passive-perception.mjs)
// share: 5e.tools' public monster data, and finding a bestiary entry in it by
// the entry's own 5e.tools link.

export const LISTS = ['src/assets/2014monsters.json', 'src/assets/2024monsters.json'];

const DATA = 'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data/bestiary/';

async function json(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json();
}

export const keyOf = (name, source) => `${name.toLowerCase()}|${source.toLowerCase()}`;

/** Every monster 5e.tools lists, by name and book. */
export async function allMonsters() {
  const index = await json(`${DATA}index.json`);
  const files = await Promise.all(Object.values(index).map((file) => json(DATA + file)));
  const monsters = new Map();
  for (const file of files) for (const m of file.monster ?? []) monsters.set(keyOf(m.name, m.source), m);
  return monsters;
}

/** "…#adult%20black%20dragon_mm" -> the key for Adult Black Dragon in MM. */
export function linkKey(link) {
  const hash = decodeURIComponent(link.split('#')[1] ?? '');
  const at = hash.lastIndexOf('_');
  return at > 0 ? keyOf(hash.slice(0, at), hash.slice(at + 1)) : null;
}

/** The first value `pick` finds on a monster, following "_copy" (a variant written as changes to another). */
export function followCopy(monster, monsters, pick, depth = 0) {
  if (!monster || depth > 5) return null;
  const value = pick(monster);
  if (value !== null && value !== undefined) return value;
  const copy = monster._copy;
  return copy ? followCopy(monsters.get(keyOf(copy.name, copy.source)), monsters, pick, depth + 1) : null;
}

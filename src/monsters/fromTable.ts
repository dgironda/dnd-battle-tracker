/**
 * Monsters out of a file somebody has: JSON the way the usual tools write it,
 * or a spreadsheet saved as CSV with a heading over each column. Names are
 * matched loosely ("Hit Points", "hit_points" and "hp" are one thing), and a
 * row without a name and hit points is passed over, not guessed at.
 */
import type { StatBlock, StatEntry } from '../utils/statBlocks';
import { lookupLink, readLookup, statBlockLink } from '../utils/links';
import { entryOf, listed, numberIn, ratingIn, ratingNumber, rowOf, type Abilities } from './numbers';
import type { AddedMonster, Edition } from './shelf';

/** A record with its field names in lower case and bare: "Hit Points" is "hitpoints". */
type Fields = Map<string, unknown>;

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const fieldsOf = (record: Record<string, unknown>): Fields =>
  new Map(Object.entries(record).map(([key, value]) => [key.toLowerCase().replace(/[^a-z]/g, ''), value]));

/** The first of these names the record has something under. */
function pick(fields: Fields, ...names: string[]): unknown {
  return names.map((name) => fields.get(name)).find((v) => v !== undefined && v !== null && v !== '');
}

/* ---------- words ---------- */

const TAGS: Record<string, (words: string) => string> = {
  hit: (w) => (/^[+-]/.test(w) ? w : `+${w}`),
  dc: (w) => `DC ${w}`,
  h: () => 'Hit: ',
  m: () => 'Miss: ',
  recharge: (w) => `(Recharge ${w ? `${w}-6` : '6'})`,
  atk: (w) => `${/m/.test(w) && /r/.test(w) ? 'Melee or Ranged' : /r/.test(w) ? 'Ranged' : 'Melee'} ${/s/.test(w) ? 'Spell' : 'Weapon'} Attack:`,
  atkr: (w) => `${/m/.test(w) && /r/.test(w) ? 'Melee or Ranged' : /r/.test(w) ? 'Ranged' : 'Melee'} Attack Roll:`,
};

/** Text with its mark-up read out: "{@damage 1d6 + 2}" is "1d6 + 2". The last pass takes a tag that held another. */
function plain(text: string): string {
  const once = (t: string) =>
    t.replace(/\{@(\w+)\s*([^{}]*)\}/g, (_, tag: string, inside: string) => {
      const words = inside.split('|')[0].trim();
      return (TAGS[tag] ?? ((w: string) => w))(words);
    });
  return once(once(text)).replace(/ {2,}/g, ' ').trim();
}

/** Any value as the words somebody would read: lists joined, and the text parts of a structured entry. */
function wordsOf(value: unknown, between = ', '): string {
  if (typeof value === 'string') return plain(value);
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map((v) => wordsOf(v, between)).filter(Boolean).join(between);
  return isRecord(value) ? partsOf(value).map((v) => wordsOf(v, between)).filter(Boolean).join('. ') : '';
}

/** A structured entry's name, and whatever it has to say. */
const partsOf = (entry: Record<string, unknown>): unknown[] => [
  entry.name,
  entry.desc ?? entry.entries ?? entry.items ?? entry.entry ?? entry.type ?? entry.value,
];

/** "walk 30 ft., fly 60 ft.", from words, or from a number under each way of moving. */
function speedOf(value: unknown): string {
  if (!isRecord(value)) return wordsOf(value);
  return Object.entries(value)
    .flatMap(([way, far]) => {
      const feet = isRecord(far) ? `${numberIn(far.number) ?? 0} ft. ${wordsOf(far.condition)}` : typeof far === 'number' ? `${far} ft.` : wordsOf(far);
      return feet ? [`${way === 'walk' ? '' : `${way} `}${feet}`.trim()] : [];
    })
    .join(', ');
}

/** "Dex +5, Con +2", from words, or from a bonus under each name. */
function bonusesOf(value: unknown): string {
  if (!isRecord(value)) return wordsOf(value);
  return Object.entries(value)
    .filter(([, bonus]) => numberIn(bonus) !== undefined)
    .map(([name, bonus]) => `${name.charAt(0).toUpperCase()}${name.slice(1)} ${numberIn(bonus)! < 0 ? '' : '+'}${numberIn(bonus)}`)
    .join(', ');
}

/** Damage types or conditions, from words or a list; a line with a condition on it is put back together. */
function typesOf(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return listed(wordsOf(value));
  const lines = value.flatMap((v) => {
    if (!isRecord(v)) return listed(wordsOf(v)) ?? [];
    const inner = v.resist ?? v.immune ?? v.vulnerable ?? v.conditionImmune ?? v.name;
    return [`${wordsOf(inner)} ${wordsOf(v.note)}`.trim()];
  });
  return lines.filter(Boolean).length ? lines.filter(Boolean) : undefined;
}

/** Traits or actions: each with a name and what it does. */
function entriesOf(value: unknown): StatEntry[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const found = value.filter(isRecord).flatMap((e) => {
    const name = wordsOf(e.name);
    const words = wordsOf(e.desc ?? e.description ?? e.entries ?? e.text, ' ');
    return name && words ? [entryOf(name, words)] : [];
  });
  return found.length ? found : undefined;
}

const SIZES: Record<string, string> = { t: 'Tiny', s: 'Small', m: 'Medium', l: 'Large', h: 'Huge', g: 'Gargantuan' };
const ALIGNMENTS: Record<string, string> = { l: 'lawful', n: 'neutral', c: 'chaotic', g: 'good', e: 'evil', u: 'unaligned', a: 'any alignment' };

/** A word, or the letters some files shorten it to. */
const spelled = (value: unknown, letters: Record<string, string>) =>
  (Array.isArray(value) ? value : [value]).map((v) => letters[wordsOf(v).toLowerCase()] ?? wordsOf(v)).join(' ').trim();

/* ---------- the monster ---------- */

/** The number in a value however it's wrapped: 15, "15 (chain mail)", [15], [{ value: 15 }], { average: 7 }. */
function deepNumber(value: unknown): number | undefined {
  const first: unknown = Array.isArray(value) ? value[0] : value;
  if (!isRecord(first)) return numberIn(first);
  const inside = fieldsOf(first);
  return numberIn(pick(inside, 'average', 'value', 'ac', 'hp', 'number', 'cr', 'max'));
}

const ABILITIES: [keyof Abilities, string][] = [
  ['str', 'strength'], ['dex', 'dexterity'], ['con', 'constitution'],
  ['int', 'intelligence'], ['wis', 'wisdom'], ['cha', 'charisma'],
];

function abilitiesOf(fields: Fields): Partial<Abilities> {
  const nested = pick(fields, 'abilities', 'abilityscores', 'stats', 'scores');
  const inside = isRecord(nested) ? fieldsOf(nested) : fields;
  return Object.fromEntries(
    ABILITIES.flatMap(([short, long]) => {
      const score = deepNumber(pick(inside, short, long) ?? pick(fields, short, long));
      return score === undefined ? [] : [[short, score]];
    }),
  );
}

function ratingOf(fields: Fields): string | undefined {
  const value = pick(fields, 'cr', 'challengerating', 'challenge');
  return ratingIn(isRecord(value) ? (value.cr ?? value.rating) : value);
}

function passiveOf(fields: Fields): number | undefined {
  const senses = pick(fields, 'senses');
  const nested = isRecord(senses) ? pick(fieldsOf(senses), 'passiveperception') : wordsOf(senses).match(/passive perception (\d+)/i)?.[1];
  return numberIn(pick(fields, 'pp', 'passive', 'passiveperception') ?? nested);
}

/** Its senses in words, with its passive Perception last. */
function sensesOf(fields: Fields, passive: number): string {
  const senses = pick(fields, 'senses');
  const seen = isRecord(senses) ? '' : wordsOf(senses).replace(/,?\s*passive perception \d+/i, '');
  return [seen, `passive Perception ${passive}`].filter(Boolean).join(', ');
}

/** Its printed block, when the file says what it does and not only its numbers. */
function blockOf(fields: Fields, cr: string | undefined, passive: number, from: string): StatBlock | undefined {
  const lists = {
    traits: entriesOf(pick(fields, 'traits', 'trait', 'specialabilities')),
    actions: entriesOf(pick(fields, 'actions', 'action')),
    bonus: entriesOf(pick(fields, 'bonusactions', 'bonus')),
    reactions: entriesOf(pick(fields, 'reactions', 'reaction')),
    legendary: entriesOf(pick(fields, 'legendaryactions', 'legendary')),
  };
  if (!Object.values(lists).some(Boolean)) return undefined;
  const lines = {
    ...lists,
    saves: bonusesOf(pick(fields, 'saves', 'save', 'savingthrows')),
    skills: bonusesOf(pick(fields, 'skills', 'skill')),
    vuln: typesOf(pick(fields, 'damagevulnerabilities', 'vulnerabilities', 'vulnerable')),
    resist: typesOf(pick(fields, 'damageresistances', 'resistances', 'resist')),
    immune: typesOf(pick(fields, 'damageimmunities', 'immunities', 'immune')),
    condImmune: typesOf(pick(fields, 'conditionimmunities', 'conditionimmune')),
  };
  return {
    size: spelled(pick(fields, 'size'), SIZES) || 'Medium',
    type: wordsOf(pick(fields, 'type')).toLowerCase() || 'creature',
    alignment: spelled(pick(fields, 'alignment'), ALIGNMENTS).toLowerCase() || 'any alignment',
    ac: String(deepNumber(pick(fields, 'ac', 'armorclass')) ?? 10),
    hp: String(deepNumber(pick(fields, 'hp', 'hitpoints')) ?? 1),
    speed: speedOf(pick(fields, 'speed')) || '30 ft.',
    senses: sensesOf(fields, passive),
    languages: wordsOf(pick(fields, 'languages')) || '—',
    cr: ratingNumber(cr),
    from,
    ...Object.fromEntries(Object.entries(lines).filter(([, v]) => v?.length)),
  };
}

/** The page the file gives for it, when that's a whole address: "n/a" isn't one. */
function linkOf(fields: Fields): string {
  const link = wordsOf(pick(fields, 'link', 'url'));
  return URL.canParse(link) ? statBlockLink(link) : '';
}

/** One record as a monster, or null for one without a name and hit points. */
function monsterFrom(record: Record<string, unknown>, edition: Edition, file: string): AddedMonster | null {
  const fields = fieldsOf(record);
  const name = wordsOf(pick(fields, 'name', 'monster', 'creature')).slice(0, 80);
  const hp = deepNumber(pick(fields, 'hp', 'hitpoints', 'maxhp'));
  if (!name || hp === undefined) return null;
  const cr = ratingOf(fields);
  const row = rowOf(
    {
      name,
      hp,
      ac: deepNumber(pick(fields, 'ac', 'armorclass', 'armor')),
      abilities: abilitiesOf(fields),
      pp: passiveOf(fields),
      init: deepNumber(pick(fields, 'init', 'initiative', 'initiativebonus')),
      cr,
      link: linkOf(fields),
    },
    edition,
    // A list can hold several books' monsters, and say which each is from.
    wordsOf(pick(fields, 'book')).slice(0, 40) || file,
  );
  const block = blockOf(fields, cr, row.pp, file);
  if (!block) return { row };
  // A look-up under another name, or the other edition's, would find that one's block and not its own.
  return { row: readLookup(row.link) ? { ...row, link: lookupLink(name, edition) } : row, block };
}

/** What a file had: its monsters, and how many entries weren't one. */
export interface ReadFile {
  monsters: AddedMonster[];
  skipped: number;
}

export function fromRecords(records: unknown[], edition: Edition, file: string): ReadFile {
  const monsters = records.map((r) => (isRecord(r) ? monsterFrom(r, edition, file) : null));
  const found = monsters.filter((m) => m !== null);
  return { monsters: found, skipped: monsters.length - found.length };
}

/** The records in some JSON: a list, the lists inside one ("monster", "results"…), or a single monster. */
export function recordsIn(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  if (!isRecord(json)) return [];
  const lists = Object.values(json).filter((v): v is unknown[] => Array.isArray(v) && v.some((r) => isRecord(r) && 'name' in r));
  const { name } = json;
  return typeof name === 'string' && fieldsOf(json).size > 4 ? [json] : lists.flat();
}

/**
 * A spreadsheet's rows, by its headings. Quoted cells may hold the separator,
 * quotes ("") and line breaks; a stray quote in any other cell is only a quote.
 */
export function rowsIn(file: string): Record<string, string>[] {
  const text = file.replace(/\r\n?/g, '\n');
  const heading = text.slice(0, text.search(/\n|$/));
  const separator = ['\t', ';', ','].find((mark) => heading.includes(mark)) ?? ',';
  const table: string[][] = [[]];
  const cell = new RegExp(`(?: *"((?:[^"]|"")*)" *|([^${separator}\\n]*))(${separator}|\\n|$)`, 'y');
  for (let found = cell.exec(text); found?.[0]; found = cell.exec(text)) {
    table[table.length - 1].push((found[1]?.replaceAll('""', '"') ?? found[2]).trim());
    if (/\n$/.test(found[3])) table.push([]);
  }
  const [names, ...rows] = table;
  return rows.filter((row) => row.some(Boolean)).map((row) => Object.fromEntries(names.map((name, i) => [name, row[i] ?? ''])));
}

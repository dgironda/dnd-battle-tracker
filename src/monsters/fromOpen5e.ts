/**
 * Monsters from Open5e's data (github.com/open5e/open5e-api, data/v1), which
 * holds whole openly licensed books. Its records are close to what fromTable.ts
 * reads from anybody's JSON, so this only puts right what's particular to them:
 * lists kept as text, empty values written "False" or "null", and the note
 * form some books are typed up in ("DC 16 Str save", "B/P/S"), spelled out the
 * way the books print it so a hit or a save can be read from it.
 */
import type { StatEntry } from '../utils/statBlocks';
import type { OpenBook } from './books';
import { fromRecords } from './fromTable';
import { modifierOf, numberIn, signed } from './numbers';
import type { AddedMonster, Edition } from './shelf';

type Fields = Record<string, unknown>;

const isFields = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);

const ABILITIES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'] as const;
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const abilityNamed = (short: string) => capital(ABILITIES.find((a) => a.startsWith(short.toLowerCase())) ?? short);

/** Text, with the ways this data writes "nothing" taken as nothing. */
const words = (value: unknown): string => (typeof value === 'string' && !/^(false|null|none|-|—)?$/i.test(value.trim()) ? value.trim() : '');

/** A list or a record kept as text inside the record. */
function inside(value: unknown): unknown {
  try {
    return JSON.parse(words(value) || 'null');
  } catch {
    return null;
  }
}

/* ---------- the words ---------- */

/** What the note form is short for, in the order it's put right. */
const SPELLED: [RegExp, string][] = [
  [/<br ?\/?>/gi, '\n'],
  [/&amp;/g, '&'],
  // Marks for bold and italics, and bullets.
  [/(\*{1,3}|\b_|(?<=\s|^)_)(\S(?:[^*_\n]*\S)?)(?:\1|_)/g, '$2'],
  [/^[ \t]*\* +/gm, '• '],
  // A comma lost on the way in left two spaces behind.
  [/([\w)]) {2,}(?=\w)/g, '$1, '],
  [/(\d)['’](?![\w'’])/g, '$1 ft.'],
  [/(\d) ?ft\b(?!\.)/g, '$1 ft.'],
  [/\bft\.{2,}/g, 'ft.'],
  [/\bB\/P\/S\b/g, 'bludgeoning, piercing, and slashing'],
  [/\bw\/(?=\w)/g, 'with '],
  [/\b1 (?:tgt|target)\b/g, 'one target'],
  // "At will: minor illusion3/day: major image"
  [/(?<=[a-z])(?=\d\/day\b)/g, '\n'],
  [/(one target\.) it: /g, '$1 Hit: '],
  // "Melee Weapon Attack. +8 to hit"
  [/ Attack\. (?=\+\d+ to hit)/g, ' Attack: '],
  [/\b(\d+) min\b\.?(?= [a-z]|[,;)])/g, '$1 min'],
];

const TYPES = 'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
/** "27 (5d10) radiant" */
const ONE_LOT = String.raw`\d+ \([^)]*\) (?:${TYPES})`;
const ABILITY = '(Str(?:ength)?|Dex(?:terity)?|Con(?:stitution)?|Int(?:elligence)?|Wis(?:dom)?|Cha(?:risma)?)';
const SAVES: [RegExp, (...found: string[]) => string][] = [
  [new RegExp(`\\bDC (\\d+) ${ABILITY} save\\b`, 'gi'), (_, dc, short) => `DC ${dc} ${abilityNamed(short)} saving throw`],
  [new RegExp(`\\(DC (\\d+) ${ABILITY} half\\)`, 'g'), (_, dc, short) => `(DC ${dc} ${abilityNamed(short)} saving throw for half)`],
  // "If target is a creature: DC 12 Constitution saving throw or…"
  [/\b([Tt])arget: DC (?=\d+ \w+ saving throw or\b)/g, (_, t) => `${t}arget must succeed on a DC `],
  [/: DC (?=\d+ \w+ saving throw or\b)/g, () => ', it must succeed on a DC '],
  [/\bmust make DC (?=\d)/g, () => 'must make a DC '],
  [/\bmust (also )?make a successful (?=DC \d)/g, (_, also = '') => `must ${also}succeed on a `],
  // "Each creature in the line: 27 (5d10) radiant (DC 16 Dexterity saving throw for half)."
  [
    new RegExp(String.raw`: ((?:${ONE_LOT}(?: damage)? (?:and|plus) )?)(${ONE_LOT})(?: damage)? \((DC \d+ \w+ saving throw) for half\)`, 'g'),
    (_, first, last, save) =>
      ` must make a ${save}, taking ${first.replace(/(?<! damage) (?=(?:and|plus) $)/, ' damage ')}${last} damage on a failed save, or half as much damage on a successful one`,
  ],
];

const DISTANCE = String.raw`\d+(?:\/\d+)? ft\.`;
/** "Melee Weapon Attack: +8 to hit, 10 ft., one target, 18 (3d8+5) slashing damage": its reach and its "Hit:" aren't said. */
const SHORT_ATTACK = new RegExp(
  String.raw`^(Melee|Ranged|Melee or Ranged) (Weapon|Spell) Attack: (\+\d+) to hit,? (?:reach |range )?(${DISTANCE})(?: reach)?(?: or range (${DISTANCE}))?,? (one [^.,\d]*?(?:, in [^.,]*)?)[.,\s]*(?=\d|[A-Z]|the target)`,
);

function attackInFull(text: string): string {
  if (/\bHit:/.test(text)) return text;
  return text.replace(SHORT_ATTACK, (_, how: string, kind: string, bonus: string, near: string, far: string | undefined, who: string) => {
    const where = how === 'Ranged' ? `range ${near}` : `reach ${near}${far ? ` or range ${far}` : ''}`;
    return `${how} ${kind} Attack: ${bonus} to hit, ${where}, ${who.trim()}. Hit: `;
  });
}

/** "+ 7 (2d6) lightning." after the first damage is one more lot of it. */
const MORE_DAMAGE = new RegExp(String.raw`\bdamage \+ (\d+ \([^)]*\)) (${TYPES})\b(?: damage)?`, 'g');
/** "17 (4d6+3) lightning." after a hit, with no "damage" said. */
const BARE_DAMAGE = new RegExp(String.raw`(Hit: \d+(?: \([^)]*\))?) (${TYPES})(?= ?[.,+]| and)(?! damage)`, 'g');

/** An entry's words as a book would print them. */
function inFull(text: string): string {
  let said = text.replace(/\r/g, '');
  for (const [short, long] of SPELLED) said = said.replace(short, long);
  for (const [short, long] of SAVES) said = said.replace(short, long);
  return attackInFull(said).replace(BARE_DAMAGE, '$1 $2 damage').replace(MORE_DAMAGE, 'damage plus $1 $2 damage').trim();
}

/** A trait's or an action's name, its uses and cost worded as fromTable's reader counts them. */
const nameInFull = (name: string) =>
  (/\([^)]*$/.test(name) ? `${name})` : name)
    .replace(/\(Recharge: Short\/Long Rest\)/i, '(Recharges after a Short or Long Rest)')
    .replace(/\((\d+)\/Day, ([^)]+)\)/i, '(While $2) ($1/Day)')
    .replace(/, (\d+\/Day)\)$/i, ') ($1)')
    .replace(/\(While While /i, '(While ')
    .replace(/\(([^()]+?),? (Recharge \d[^()]*)\)/i, '($1) ($2)');

type Entry = { name: string; desc: string };

/** The traits or actions under a name. One with a name and nothing to say is the last of the one before, cut off from it. */
function entriesIn(value: unknown): Entry[] {
  const entries: Entry[] = [];
  const found = inside(value);
  for (const entry of Array.isArray(found) ? found.filter(isFields) : []) {
    const name = words(entry.name);
    const desc = inFull(words(entry.desc));
    const last = entries.at(-1);
    if (name && desc) entries.push({ name: nameInFull(name), desc });
    else if (name && last) last.desc = `${last.desc} ${inFull(name)}${/[.!?]$/.test(name) ? '' : '.'}`;
  }
  return entries;
}

/**
 * Legendary actions, with a cost noted as "(2)" said in full. The panel says it
 * can take three, so what the book says of that is only kept for one that can't.
 */
function legendaryOf(fields: Fields): Entry[] {
  const said = inFull(words(fields.legendary_desc));
  const others = /\bcan take [^3\s]\S* legendary action/i.test(said) ? [{ name: 'How many', desc: said }] : [];
  const actions = entriesIn(fields.legendary_actions_json)
    .filter(({ name }) => !/\bcan take 3 legendary actions$/i.test(name))
    .map((e) => ({ ...e, name: e.name.replace(/\((\d)\)$/, '(Costs $1 Actions)') }));
  return actions.length ? [...others, ...actions] : [];
}

/* ---------- the numbers ---------- */

const scoresOf = (fields: Fields) => ABILITIES.map((ability) => numberIn(fields[ability]) ?? 10);

/** Saves that aren't only the ability's modifier. */
function savesOf(fields: Fields): string {
  const scores = scoresOf(fields);
  return ABILITIES.flatMap((ability, i) => {
    const bonus = numberIn(fields[`${ability}_save`]);
    // Past 30 a score is brought down to it (rowOf), and its modifier with it.
    return bonus === undefined || bonus === modifierOf(Math.min(scores[i], 30)) ? [] : [`${capital(ability).slice(0, 3)} ${signed(bonus)}`];
  }).join(', ');
}

const passiveSaid = (fields: Fields) => numberIn(words(fields.senses).match(/passive perception (\d+)/i)?.[1]);

/** Passive Perception: with its senses, or for the books that leave it out there, in place of its Perception. */
function passiveOf(fields: Fields): number | undefined {
  const other = numberIn(fields.perception);
  return passiveSaid(fields) ?? (other !== undefined && other >= 5 && !words(fields.skills_json) ? other : undefined);
}

/** Skills. One book has every monster's bare Wisdom modifier down as Perception: its passive says what it is. */
function skillsOf(fields: Fields): string {
  const skills = inside(fields.skills_json);
  if (!isFields(skills)) return '';
  const wisdom = modifierOf(numberIn(fields.wisdom) ?? 10);
  const passive = passiveSaid(fields);
  return Object.entries(skills)
    .flatMap(([skill, value]) => {
      let bonus = numberIn(value);
      if (/^perception$/i.test(skill) && bonus === wisdom) bonus = passive === undefined || passive - 10 === wisdom ? undefined : passive - 10;
      return bonus === undefined ? [] : [`${skill.split(/[ _]/).map(capital).join(' ')} ${signed(bonus)}`];
    })
    .join(', ');
}

/** "30 ft., fly 60 ft. (hover)" */
function speedOf(value: unknown): string {
  const speeds = inside(value);
  if (!isFields(speeds)) return '';
  const ways = Object.entries(speeds).flatMap(([way, far]) => {
    if (typeof far !== 'number') return [];
    return [`${way === 'walk' ? '' : `${way === 'bur.' ? 'burrow' : way} `}${far} ft.${way === 'fly' && speeds.hover ? ' (hover)' : ''}`];
  });
  return ways.join(', ');
}

const CONDITIONS = /^(blinded|charmed|deafened|exhaustion|fatigue|frightened|grappled|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)$/;

/** Damage types it takes less or more of. "damage from nonmagical weapons" names none: it's the three a weapon does. */
const damageIn = (value: unknown): string =>
  inFull(words(value))
    .toLowerCase()
    .replace(/,(?=\S)/g, ', ')
    .replace(/\bnonmagic (bludgeoning, piercing, and slashing) (?:attacks|weapons)/g, '$1 from nonmagical attacks')
    .replace(/(^|; |, )damage from (?=nonmagical)/g, '$1bludgeoning, piercing, and slashing from ')
    .replace(/, (?=bludgeoning, piercing,? (?:and |or )?slashing(?: damage)? from)/g, '; ')
    .replace(/(from [^;]*), (?=\w+ resilience\b)/g, '$1; ');

/** Some lists of immunities run conditions in with the damage. */
function immunitiesOf(fields: Fields): { damage: string; conditions: string } {
  const damage = damageIn(fields.damage_immunities).split(/,\s*/);
  const stray = damage.filter((line) => CONDITIONS.test(line));
  const conditions = [...inFull(words(fields.condition_immunities)).toLowerCase().split(/,\s*/), ...stray].filter(Boolean);
  return { damage: damage.filter((line) => !CONDITIONS.test(line)).join(', '), conditions: [...new Set(conditions)].map(capital).join(', ') };
}

/* ---------- the monster ---------- */

/** The record as fromTable.ts would like it. */
function asRecord(fields: Fields): Fields {
  const legendary = legendaryOf(fields);
  const own = new Set(legendary.map((e) => e.name));
  const passive = passiveOf(fields);
  const { damage, conditions } = immunitiesOf(fields);
  const subtype = words(fields.subtype);
  // A few attacks are down among the traits.
  const traits = entriesIn(fields.special_abilities_json);
  const isAttack = (e: Entry) => /^(Melee|Ranged)\b[^:]{0,30} Attack:/.test(e.desc);
  return {
    ...Object.fromEntries(ABILITIES.map((ability) => [ability, fields[ability]])),
    name: fields.name,
    hp: fields.hit_points,
    ac: fields.armor_class,
    cr: fields.challenge_rating,
    pp: passive,
    size: capital(words(fields.size)),
    type: `${words(fields.type)}${subtype ? ` (${subtype})` : ''}`,
    alignment: words(fields.alignment),
    speed: speedOf(fields.speed_json),
    saves: savesOf(fields),
    skills: skillsOf(fields),
    vulnerabilities: damageIn(fields.damage_vulnerabilities),
    resistances: damageIn(fields.damage_resistances),
    immunities: damage,
    conditionimmunities: conditions,
    senses: inFull(words(fields.senses)),
    languages: inFull(words(fields.languages)).replace(/,(?=\S)/g, ', '),
    traits: traits.filter((e) => !isAttack(e)),
    actions: [...entriesIn(fields.actions_json), ...traits.filter(isAttack)],
    // One book prints its legendary actions here as well.
    bonusactions: entriesIn(fields.bonus_actions_json).filter((e) => !own.has(e.name)),
    reactions: entriesIn(fields.reactions_json),
    legendaryactions: legendary,
  };
}

const usesOf = (traits: StatEntry[] | undefined, name: string) => traits?.find((t) => t.n.startsWith(name))?.u;

/** What's in the book and not in the numbers: its armor, its hit dice, how often it shrugs off a save. */
function finished({ row, block }: AddedMonster, fields: Fields, book: OpenBook): AddedMonster {
  const credited = { ...row, credit: `${book.name} ${book.credit}` };
  if (!block) return { row: credited };
  const armor = words(fields.armor_desc);
  const dice = words(fields.hit_dice).replace(/\s*([+-])\s*/g, ' $1 ');
  const resist = usesOf(block.traits, 'Legendary Resistance');
  return {
    row: credited,
    block: {
      ...block,
      alignment: words(fields.alignment).toLowerCase(),
      ac: armor ? `${block.ac} (${armor})` : block.ac,
      hp: dice ? `${block.hp} (${dice})` : block.hp,
      ...(resist ? { legendaryResist: resist } : {}),
      credit: credited.credit,
    },
  };
}

/**
 * A book's monsters. One that has the name of a monster BattleTracker comes
 * with (`taken`, in lower case) is this book's own take on it, so it stands
 * beside it with the book after its name: "Goblin (Black Flag)".
 */
export function fromOpen5e(json: unknown, book: OpenBook, edition: Edition, taken: ReadonlySet<string>): AddedMonster[] {
  const records = Array.isArray(json) ? json.map((r) => (isFields(r) ? r.fields : null)).filter(isFields) : [];
  return records.flatMap((fields) => {
    const name = words(fields.name);
    const record = { ...asRecord(fields), name: taken.has(name.toLowerCase()) ? `${name} (${book.code})` : name, book: book.code };
    return fromRecords([record], edition, book.name).monsters.map((m) => finished(m, fields, book));
  });
}

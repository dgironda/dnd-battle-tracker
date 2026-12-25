/**
 * A creature as MPMB's sheets write one (their `CreatureList`), made into a
 * monster for the lists: its row, and a printed stat block worded as the book
 * would word it, so the HP window's damage types and dmOS's rolls read it like
 * any other.
 */
import type { StatBlock, StatEntry } from '../utils/statBlocks';
import { entryOf, listed, modifierOf, numberIn, proficiencyFor, ratingIn, ratingNumber, rowOf, signed, type Abilities } from './numbers';
import type { Creature } from './readScript';
import type { AddedMonster, Edition } from './shelf';

const SIZES = ['Gargantuan', 'Huge', 'Large', 'Medium', 'Small', 'Tiny'];
const KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const SHORT = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'];
const CONDITIONS = /^(blinded|charmed|deafened|exhaustion|frightened|grappled|incapacitated|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)\b/i;

/** Text as it's written, without the sheet's own marks for bold and italics. */
const words = (value: unknown): string => (typeof value === 'string' ? value.replace(/\*+([^*\n]+)\*+/g, '$1') : '');
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const entries = (value: unknown): Creature[] => list(value).filter((v): v is Creature => !!v && typeof v === 'object');
/** "60 ft" as the books print it: "60 ft." */
const feet = (value: string) => value.replace(/\bft\b(?!\.)/g, 'ft.');
const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** What the sums in an attack start from. */
interface Sums {
  edition: Edition;
  /** Str to Cha, as modifiers. */
  mods: number[];
  proficiency: number;
}

/** An extra on an attack: a number, or an ability by its short name. */
function extra(value: unknown, { mods }: Sums): number {
  const ability = SHORT.indexOf(words(value));
  return ability >= 0 ? mods[ability] : (numberIn(value) ?? 0);
}

/** "10 (2d6 + 3) piercing damage", or nothing for an attack that does none. */
function damageWords(attack: Creature, mod: number, edition: Edition): string {
  const [count, die, type] = list(attack.damage);
  const dice = numberIn(count);
  if (dice === undefined) return '';
  const sides = numberIn(die) ?? 1;
  const average = Math.max(sides > 1 ? Math.floor((dice * (sides + 1)) / 2) + mod : dice + mod, 1);
  const plus = mod ? ` ${mod < 0 ? '-' : '+'} ${Math.abs(mod)}` : '';
  const kind = edition === '2024' ? capital(words(type)) : words(type).toLowerCase();
  return `${average}${sides > 1 ? ` (${dice}d${sides}${plus})` : ''} ${kind} damage`.replace(/ {2,}/g, ' ');
}

/** Where an attack reaches, and what kind that makes it: "Melee (5 ft)", "Melee, 20/60 ft", "80/320 ft". */
function reachOf(range: string): { how: string; where: string } {
  const thrown = range.match(/^melee,?\s*(?:\(([^)]*)\))?,?\s*(\d.*)?$/i);
  if (!thrown) return { how: 'Ranged', where: `range ${feet(range)}` };
  const reach = `reach ${feet(thrown[1] ?? '5 ft')}`;
  return thrown[2] ? { how: 'Melee or Ranged', where: `${reach} or range ${feet(thrown[2])}` } : { how: 'Melee', where: reach };
}

const sentence = (value: string) => value && (/[.!?]$/.test(value) ? value : `${value}.`);

/** "Melee Weapon Attack: +5 to hit, reach 5 ft., one target.", or as 2024's books put it. */
function rollWords(range: string, bonus: string, edition: Edition): string {
  const { how, where } = reachOf(range);
  return edition === '2024' ? `${how} Attack Roll: ${bonus}, ${where}` : `${how} Weapon Attack: ${bonus} to hit, ${where}, one target.`;
}

/** An attack that asks for a save instead of rolling to hit. */
function saveWords(range: string, dc: number, damage: string, more: string): string {
  return [feet(range), `DC ${dc}`, damage].filter(Boolean).join(', ').concat(`${damage ? '.' : ';'} ${more}`).trim();
}

/**
 * One attack, as its book would print it. `inFull` is what the script says of
 * it at length somewhere else, which is better than the attack's own shorthand.
 */
function attackWords(attack: Creature, inFull: string | undefined, sums: Sums): string {
  const mod = sums.mods[(numberIn(attack.ability) ?? 1) - 1] ?? 0;
  const [toHit, toDamage] = list(attack.modifiers);
  const damage = damageWords(attack, (attack.abilitytodamage === false ? 0 : mod) + extra(toDamage, sums), sums.edition);
  const range = words(attack.range);
  const more = sentence(inFull ?? words(attack.description));
  if (attack.dc) return inFull ?? saveWords(range, 8 + sums.proficiency + mod + extra(toHit, sums), damage, more);
  // Something it does to itself or its surroundings, kept among its attacks for the sheet's sake.
  if (!damage && !/\d/.test(range)) return more;
  const roll = rollWords(range, signed(mod + sums.proficiency + extra(toHit, sums)), sums.edition);
  return `${roll} Hit: ${[sentence(damage), more].filter(Boolean).join(' ')}`;
}

/** Traits or actions, speaking of the monster by name where the script leaves a gap for it. */
function told(value: unknown, itself: string): StatEntry[] {
  return entries(value)
    .filter((e) => words(e.name) && words(e.description))
    .map((e) => entryOf(words(e.name), words(e.description).replaceAll('[THIS]', itself)));
}

/** Its attacks, then its other actions. An action that only says more about an attack goes in with that attack. */
function actionsOf(creature: Creature, rest: StatEntry[], traits: StatEntry[], sums: Sums): StatEntry[] {
  const attacks = entries(creature.attacks).map((a) => {
    const { n } = entryOf(words(a.name), '');
    const same = (e: StatEntry) => e.n.toLowerCase() === n.toLowerCase();
    const said = rest.find(same) ?? (a.dc ? traits.find(same) : undefined);
    return { ...entryOf(words(a.name), attackWords(a, said?.d, sums)), ...(said?.r ? { r: said.r } : {}), ...(said?.u ? { u: said.u } : {}) };
  });
  const names = new Set(attacks.map((a) => a.n.toLowerCase()));
  const multi = (e: StatEntry) => e.n === 'Multiattack';
  const others = rest.filter((e) => !names.has(e.n.toLowerCase()));
  return [...others.filter(multi), ...attacks, ...others.filter((e) => !multi(e))];
}

/** "Dex +5, Con +2", from the script's six numbers (empty where it's only the modifier). */
function savesOf(value: unknown): string {
  return list(value)
    .flatMap((bonus, i) => (numberIn(bonus) === undefined ? [] : [`${SHORT[i]} ${signed(numberIn(bonus)!)}`]))
    .join(', ');
}

function skillsOf(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  return Object.entries(value)
    .map(([skill, bonus]) => `${skill.replace(/\b[a-z]/g, (c) => c.toUpperCase())} ${signed(numberIn(bonus) ?? 0)}`)
    .join(', ');
}

/** Immunities: 2014's scripts keep damage and conditions apart, 2024's run them together with a ";" between. */
function immunitiesOf(creature: Creature): Pick<StatBlock, 'immune' | 'condImmune'> {
  const all = [words(creature.damage_immunities), words(creature.immunities), words(creature.condition_immunities)].join(';');
  const lines = listed(all) ?? [];
  const conditions = lines.filter((line) => CONDITIONS.test(line)).map(capital);
  const damage = lines.filter((line) => !CONDITIONS.test(line)).map((line) => line.toLowerCase());
  return { ...(damage.length ? { immune: damage } : {}), ...(conditions.length ? { condImmune: conditions } : {}) };
}

const damageList = (...values: unknown[]) => listed(values.map(words).join(';').toLowerCase());

/** "22 (4d8)", or only the number when the script has no hit dice. */
function hitPoints(creature: Creature): string {
  const [dice, die] = list(creature.hd).map(numberIn);
  return `${numberIn(creature.hp) ?? 1}${dice && die ? ` (${dice}d${die})` : ''}`;
}

/** The block's own lines: size to languages. */
function detailsOf(creature: Creature, cr: string | undefined, passive: number, from: string) {
  const size = SIZES[numberIn(Array.isArray(creature.size) ? creature.size[0] : creature.size) ?? 3] ?? 'Medium';
  const subtype = words(creature.subtype);
  return {
    size,
    type: `${words(creature.type).toLowerCase()}${subtype ? ` (${subtype.toLowerCase()})` : ''}`,
    alignment: words(creature.alignment).toLowerCase(),
    ac: `${numberIn(creature.ac) ?? 10}`,
    hp: hitPoints(creature),
    speed: feet(words(creature.speed)).toLowerCase(),
    senses: [feet(words(creature.senses)).replace(/^[A-Z]/, (c) => c.toLowerCase()), `passive Perception ${passive}`].filter(Boolean).join(', '),
    languages: words(creature.languages) || '—',
    cr: ratingNumber(cr),
    from,
  };
}

/** Lines a block only has when there's something on them. */
const kept = <T extends object>(lines: T): Partial<T> =>
  Object.fromEntries(Object.entries(lines).filter(([, v]) => (Array.isArray(v) ? v.length : v))) as Partial<T>;

/** Adds its proficiency to initiative, as some 2024 monsters do. */
const quickOff = (creature: Creature) =>
  entries(creature.addMod).some((m) => words(m.field) === 'Init' && words(m.mod) === 'Prof');

/** The monster, or null for an entry that hasn't the numbers of one. `book` goes on its row, `from` under its block. */
export function fromMpmb(creature: Creature, edition: Edition, book: string, from: string): AddedMonster | null {
  const name = words(creature.name).trim().slice(0, 80);
  const hp = numberIn(creature.hp);
  if (!name || hp === undefined) return null;

  const scores = list(creature.scores).map((s) => numberIn(s) ?? 10);
  const abilities = Object.fromEntries(KEYS.map((key, i) => [key, scores[i] ?? 10])) as unknown as Abilities;
  const mods = KEYS.map((key) => modifierOf(abilities[key]));
  const cr = ratingIn(creature.challengeRating);
  const proficiency = numberIn(creature.proficiencyBonus) ?? proficiencyFor(cr);
  const row = rowOf(
    {
      name,
      hp,
      ac: numberIn(creature.ac),
      abilities,
      pp: numberIn(creature.passivePerception),
      init: mods[1] + (quickOff(creature) ? proficiency : 0),
      cr,
    },
    edition,
    book,
  );

  const itself = words(creature.nameThis) || name.toLowerCase();
  const allTraits = [...told(creature.features, itself), ...told(creature.traits, itself)];
  const actions = actionsOf(creature, told(creature.actions, itself), allTraits, { edition, mods, proficiency });
  const acted = new Set(actions.map((a) => a.n.toLowerCase()));
  const block: StatBlock = {
    ...detailsOf(creature, cr, row.pp, from),
    ...kept({
      saves: savesOf(creature.saves),
      skills: skillsOf(creature.skills),
      vuln: damageList(creature.damage_vulnerabilities, creature.vulnerabilities),
      resist: damageList(creature.damage_resistances, creature.resistances),
      // A breath weapon told of among the traits is an action already.
      traits: allTraits.filter((t) => !acted.has(t.n.toLowerCase())),
      actions,
    }),
    ...immunitiesOf(creature),
  };
  return { row, block };
}

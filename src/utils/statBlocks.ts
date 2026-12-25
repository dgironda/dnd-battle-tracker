/**
 * Full stat blocks for the SRD monsters, loaded on demand.
 *
 * The bestiaries (assets/2014monsters.json, 2024monsters.json) hold only the
 * numbers a row needs. The SRD monsters also have a printed block (traits,
 * actions, legendary actions, resistances) in assets/statblocks/, built by
 * tools/build-statblocks.mjs and keyed by the bestiary name in lower case.
 * Each edition's file is its own chunk, fetched the first time a stat panel
 * or HP window asks, so the page itself loads no heavier.
 *
 * Monsters somebody added from a book or a file (src/monsters/shelf.ts) bring
 * their own blocks, laid over these.
 *
 * A monster finds its block by the name its look-up link carries (so a renamed
 * "Goblin 3" or "Snarl the Goblin" still finds it), or failing that by its own
 * name with any trailing number taken off.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { addedMonsters, onShelfChange, shelfVersion, type Edition } from '../monsters/shelf';
import { readLookup } from './links';

/** One trait or action, as printed. */
export interface StatEntry {
  n: string;
  d: string;
  /** Recharge: the lowest d6 roll that brings it back ("Recharge 5–6" is 5). */
  r?: number;
  /** Uses per day. */
  u?: number;
  /** Comes back after a short or long rest. */
  rest?: boolean;
}

export interface StatBlock {
  size: string;
  type: string;
  alignment: string;
  ac: string;
  hp: string;
  speed: string;
  saves?: string;
  skills?: string;
  vuln?: string[];
  resist?: string[];
  immune?: string[];
  condImmune?: string[];
  senses: string;
  languages: string;
  cr: number;
  xp?: number;
  traits?: StatEntry[];
  actions?: StatEntry[];
  bonus?: StatEntry[];
  reactions?: StatEntry[];
  legendary?: StatEntry[];
  /** Legendary Resistance uses per day. */
  legendaryResist?: number;
  /** The book or file an added monster is from. Without it, the block is the SRD's. */
  from?: string;
  /** Whose it is and under what license, when it's from an open book (src/monsters/books.ts). */
  credit?: string;
}

type Book = Record<string, StatBlock>;

/** Legendary actions a monster can take between its turns, when the block doesn't say. */
export const LEGENDARY_ACTIONS = 3;

const SRD: Record<Edition, () => Promise<{ default: unknown }>> = {
  '2014': () => import('../assets/statblocks/2014.json'),
  '2024': () => import('../assets/statblocks/2024.json'),
};

const books: Partial<Record<Edition, Book>> = {};
const loading: Partial<Record<Edition, Promise<Book>>> = {};

// The next one to ask reads the shelf as it is now.
onShelfChange(() => {
  for (const edition of ['2014', '2024'] as const) {
    delete books[edition];
    delete loading[edition];
  }
});

async function readBook(edition: Edition): Promise<Book> {
  const [srd, added] = await Promise.all([SRD[edition](), addedMonsters(edition)]);
  const blocks = added.flatMap(({ row, block }) => (block ? [[row.name.toLowerCase(), block] as const] : []));
  return { ...(srd.default as Book), ...Object.fromEntries(blocks) };
}

function loadBook(edition: Edition): Promise<Book> {
  if (books[edition]) return Promise.resolve(books[edition]);
  const asked = shelfVersion();
  loading[edition] ??= readBook(edition).then((book) => {
    if (asked === shelfVersion()) books[edition] = book;
    return book;
  });
  return loading[edition];
}

/** Where to look a monster up: which edition's file, under which name. */
export function statBlockKey(
  link: string | undefined,
  name: string,
  fallback: Edition,
): { edition: Edition; key: string } {
  const lookup = readLookup(link);
  if (lookup) return { edition: lookup.edition ?? fallback, key: lookup.name };
  return { edition: fallback, key: name.replace(/\s+\d+$/, '').trim().toLowerCase() };
}

/** The block if its edition is already loaded; null if there is none, undefined if not loaded yet. */
function cachedStatBlock(edition: Edition, key: string): StatBlock | null | undefined {
  const book = books[edition];
  return book ? book[key] ?? null : undefined;
}

export async function getStatBlock(edition: Edition, key: string): Promise<StatBlock | null> {
  return (await loadBook(edition))[key] ?? null;
}

/**
 * A monster's printed block, or null for a monster without one (it keeps its
 * link) and while the file is still on its way.
 */
function useStatBlock(
  link: string | undefined,
  name: string,
  fallback: Edition,
  enabled = true,
): StatBlock | null {
  const { edition, key } = statBlockKey(link, name, fallback);
  const shelf = useSyncExternalStore(onShelfChange, shelfVersion);
  const [block, setBlock] = useState<StatBlock | null>(() => cachedStatBlock(edition, key) ?? null);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const cached = cachedStatBlock(edition, key);
    if (cached !== undefined) setBlock(cached);
    else getStatBlock(edition, key).then((b) => live && setBlock(b), () => live && setBlock(null));
    return () => {
      live = false;
    };
  }, [edition, key, enabled, shelf]);
  return enabled ? block : null;
}

/* ---------- damage types ---------- */

export const DAMAGE_TYPES = [
  'acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic',
  'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder',
] as const;
export type DamageType = (typeof DAMAGE_TYPES)[number];

export interface TypedDamage {
  amount: number;
  /** Why it isn't what was typed: "halved: resistant to fire". Empty when unchanged. */
  why: string;
}

/** The first line in `lines` that names `type`, as printed (it may carry a condition, "from nonmagical attacks"). */
function naming(lines: string[] | undefined, type: string): string | undefined {
  return lines?.find((l) => new RegExp(`\\b${type}\\b`, 'i').test(l));
}

/** What the printed line adds beyond the type itself, to show the DM: " (from nonmagical attacks)". */
function condition(line: string): string {
  const rest = line.match(/\b(from|that|while|unless|except)\b.*$/i)?.[0];
  return rest ? ` (${rest.trim()})` : '';
}

/**
 * Damage of one type, against a monster's resistances, immunities and
 * vulnerabilities. Immune: none. Resistant: halved, rounded down. Vulnerable:
 * doubled. Conditional lines ("from nonmagical attacks") still apply, and say
 * so, so the DM can pick no type when the condition isn't met.
 */
export function typedDamage(amount: number, type: DamageType | '', block: StatBlock | null): TypedDamage {
  if (!type || !block || amount <= 0) return { amount, why: '' };
  const immune = naming(block.immune, type);
  if (immune) return { amount: 0, why: `ignored: immune to ${type}${condition(immune)}` };
  const resist = naming(block.resist, type);
  const vuln = naming(block.vuln, type);
  if (resist && vuln) return { amount, why: `resistant and vulnerable to ${type}: they cancel` };
  if (resist) return { amount: Math.floor(amount / 2), why: `halved: resistant to ${type}${condition(resist)}` };
  if (vuln) return { amount: amount * 2, why: `doubled: vulnerable to ${type}` };
  return { amount, why: '' };
}

/** Whether a block has anything a damage type would change. */
export function hasDamageTraits(block: StatBlock | null): boolean {
  return !!(block?.immune?.length || block?.resist?.length || block?.vuln?.length);
}

/** Damage types that do something to this monster, for the picker's hints. */
export function damageNote(type: DamageType, block: StatBlock | null): string {
  if (!block) return '';
  if (naming(block.immune, type)) return 'immune';
  if (naming(block.resist, type)) return 'resists';
  if (naming(block.vuln, type)) return 'vulnerable';
  return '';
}

/** Every action with a recharge, by name, for the pips. */
export function rechargeActions(block: StatBlock | null): StatEntry[] {
  if (!block) return [];
  return [...(block.actions ?? []), ...(block.bonus ?? []), ...(block.reactions ?? []), ...(block.traits ?? [])].filter(
    (a) => a.r,
  );
}

/** A combatant's block, by the rules version in Options for one with no bestiary link. Monsters only. */
export function useCombatantStatBlock(
  c: { link?: string; name: string; type: 'hero' | 'monster' },
  version: 'twentyFourteen' | 'twentyTwentyFour',
): StatBlock | null {
  return useStatBlock(c.link, c.name, version === 'twentyTwentyFour' ? '2024' : '2014', c.type === 'monster');
}

/** Reading a monster's numbers and words out of whatever an add-on or a file has: always a sound value, never an error. */
import { lookupLink } from '../utils/links';
import type { StatEntry } from '../utils/statBlocks';
import type { Edition, MonsterRow } from './shelf';

/** The first number in a value: 7, "7 (2d6)", "+2", and "−1" with the books' own minus sign. Nothing for one without a number. */
export function numberIn(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : Number(typeof value === 'string' ? value.replace('−', '-').match(/-?\d+(\.\d+)?/)?.[0] : NaN);
  return Number.isFinite(n) ? n : undefined;
}

const within = (n: number, min: number, max: number) => Math.min(Math.max(Math.trunc(n), min), max);

export const modifierOf = (score: number) => Math.floor((score - 10) / 2);
export const signed = (n: number) => (n < 0 ? `${n}` : `+${n}`);

const FRACTIONS: Record<string, string> = { '0.125': '1/8', '0.25': '1/4', '0.5': '1/2' };

/** Excel takes a rating of 1/4 for a date, and saves "4-Jan" (or "01-Apr", where the day comes first). */
const AS_DATES: Record<string, string> = { '2-jan': '1/2', '4-jan': '1/4', '8-jan': '1/8', '1-feb': '1/2', '1-apr': '1/4', '1-aug': '1/8' };

/** A challenge rating as printed, "1/4" or "5"; nothing for one that isn't a rating. */
export function ratingIn(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const written = String(value).trim();
  const words = AS_DATES[written.toLowerCase().replace(/^0/, '')] ?? written.match(/\d+\/\d+|\d+(\.\d+)?/)?.[0];
  return words && (FRACTIONS[words] ?? words);
}

/** A printed rating as the number a stat block holds: "1/4" is 0.25. */
export function ratingNumber(cr: string | undefined): number {
  const [over, under = 1] = (cr ?? '0').split('/').map(Number);
  return over / under;
}

/** By rating: +2 up to 4, one more every four after. */
export const proficiencyFor = (cr: string | undefined) => 2 + Math.max(0, Math.floor((ratingNumber(cr) - 1) / 4));

export type Abilities = Pick<MonsterRow, 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'>;

/** What was read, before it's made sound. */
export interface Found {
  name: string;
  hp: number;
  ac?: number;
  abilities: Partial<Record<keyof Abilities, number>>;
  /** Passive Perception; worked out from Wisdom without one. */
  pp?: number;
  /** Initiative bonus; the Dexterity modifier without one. */
  init?: number;
  cr?: string;
  link?: string;
}

export function rowOf(found: Found, edition: Edition, book: string): MonsterRow {
  const score = (key: keyof Abilities) => within(found.abilities[key] ?? 10, 1, 30);
  const dex = score('dex');
  const wis = score('wis');
  return {
    name: found.name,
    link: found.link || lookupLink(found.name, edition),
    hp: within(found.hp, 1, 9999),
    ac: within(found.ac ?? 10, 0, 50),
    str: score('str'),
    dex,
    con: score('con'),
    int: score('int'),
    wis,
    cha: score('cha'),
    pp: within(found.pp ?? 10 + modifierOf(wis), 0, 50),
    init: within(found.init ?? modifierOf(dex), -10, 30),
    ...(found.cr ? { cr: found.cr } : {}),
    book,
  };
}

/** A trait or action, with its "(Recharge 5-6)" or "(3/Day)" taken off the name and counted. */
export function entryOf(name: string, words: string): StatEntry {
  const recharge = name.match(/\(recharge (\d)[^)]*\)/i);
  const perDay = name.match(/\((\d+)\/day[^)]*\)/i);
  const rest = /\(recharges? after a[^)]*rest\)/i.test(name);
  return {
    n: name.replace(/\s*\((recharge|\d+\/day)[^)]*\)/gi, '').trim(),
    d: words.trim(),
    ...(recharge ? { r: Number(recharge[1]) } : {}),
    ...(perDay ? { u: Number(perDay[1]) } : {}),
    ...(rest ? { rest } : {}),
  };
}

/** Damage types or conditions as a stat block lists them: one a line, but a line with a condition on it ("from nonmagical attacks") whole. */
export function listed(words: string): string[] | undefined {
  const lines = words
    .split(';')
    .flatMap((part) => (/\b(from|that|while|unless|except)\b/i.test(part) ? [part] : part.split(/,\s*(?:and\s+)?/)))
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length ? lines : undefined;
}

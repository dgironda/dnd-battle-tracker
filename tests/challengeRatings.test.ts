import { describe, it, expect } from 'vitest';
import monsters2014 from '../src/assets/2014monsters.json';
import monsters2024 from '../src/assets/2024monsters.json';

/**
 * Challenge ratings in both bestiaries (tools/add-challenge-ratings.mjs), for
 * dmOS's Encounter Builder: a rating as the books write it, or none for a
 * creature that has none (a summoned spirit, a sidekick).
 */

type Listed = { name: string; cr?: string };
const RATING = /^(\d+|1\/[248])$/;
const crOf = (list: Listed[], name: string) => list.find((m) => m.name === name)?.cr;
/** "1/4" -> 0.25. */
const valueOf = (cr: string) => (cr.includes('/') ? 1 / Number(cr.split('/')[1]) : Number(cr));

describe('challenge ratings', () => {
  it.each([
    ['2014', monsters2014 as Listed[]],
    ['2024', monsters2024 as Listed[]],
  ])('are written as the books write them in the %s list, for nearly every monster', (_, list) => {
    const rated = list.filter((m) => m.cr !== undefined);
    expect(rated.filter((m) => !RATING.test(m.cr!) || valueOf(m.cr!) > 30).map((m) => `${m.name}: ${m.cr}`)).toEqual([]);
    expect(rated.length / list.length).toBeGreaterThan(0.95);
  });

  it('match the books for some old friends', () => {
    expect(crOf(monsters2014, 'Goblin')).toBe('1/4');
    expect(crOf(monsters2014, 'Adult Red Dragon')).toBe('17');
    expect(crOf(monsters2014, 'Tarrasque')).toBe('30');
    expect(crOf(monsters2024, 'Goblin Warrior')).toBe('1/4');
    expect(crOf(monsters2024, 'Steam Mephit')).toBe('1/4');
  });
});

/**
 * Passive Perception (tools/add-passive-perception.mjs): every monster had
 * "pp": 0 before, so Monster Manager showed PP 0. Checked once against the
 * SRD's own stat blocks (5e-bits 5e-database): all 312 SRD 5.1 monsters in
 * the 2014 list and 322 SRD 5.2 in the 2024 list agree, two where that data
 * misprints and the stat block's 10 + Perception settles it (Blink Dog 13, Spider 10).
 */
type Watched = { name: string; wis: number; pp: number };
const ppOf = (list: Watched[], name: string) => list.find((m) => m.name === name)?.pp;

describe('passive Perception', () => {
  it.each([
    ['2014', monsters2014 as Watched[]],
    ['2024', monsters2024 as Watched[]],
  ])('is filled in for every monster in the %s list, never below 10 + Wisdom modifier by more than a few odd books', (_, list) => {
    expect(list.filter((m) => !Number.isInteger(m.pp) || m.pp < 1 || m.pp > 40).map((m) => `${m.name}: ${m.pp}`)).toEqual([]);
    const belowWisdom = list.filter((m) => m.pp < 10 + Math.floor((m.wis - 10) / 2));
    expect(belowWisdom.length).toBeLessThanOrEqual(3);
  });

  it('matches the stat blocks: 10 + the Perception bonus, or 10 + Wisdom modifier without one', () => {
    expect(ppOf(monsters2014, 'Adult Black Dragon')).toBe(21); // Perception +11
    expect(ppOf(monsters2014, 'Goblin')).toBe(9); // Wisdom 8
    expect(ppOf(monsters2014, 'Blink Dog')).toBe(13); // Perception +3
    expect(ppOf(monsters2014, 'Spider')).toBe(10); // Wisdom 10, no Perception
    expect(ppOf(monsters2024, 'Goblin Warrior')).toBe(9);
  });
});

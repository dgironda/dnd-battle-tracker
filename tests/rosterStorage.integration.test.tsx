/** @vitest-environment jsdom */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RosterProvider, useHeroes, useMonsters } from '../src/hooks/rosterContext';
import { getCampaignStamps, STORAGE_KEYS } from '../src/utils/LocalStorage';
import type { Hero, Monster } from '../src/types/index';

/**
 * The party and the monsters follow storage, and are only written back when
 * they're changed here. Writing back what dmOS had just sent stamped it as the
 * newest, and the next hero's damage, sent a moment later, was lost.
 */

const mira = (currHp: number) => ({ id: 'mira', name: 'Mira', player: '', hp: 20, maxHp: 20, currHp, tHp: 0, ac: 14, conditions: [] }) as unknown as Hero;

let heroes: ReturnType<typeof useHeroes>;
let monsters: ReturnType<typeof useMonsters>;
function Peek() {
  heroes = useHeroes();
  monsters = useMonsters();
  return null;
}

/** What dmOS's window does: the value straight into storage, then the browser tells this page. */
const sent = (key: string, list: unknown[]) => {
  localStorage.setItem(key, JSON.stringify(list));
  window.dispatchEvent(new StorageEvent('storage', { key }));
};
const stored = (key: string) => JSON.parse(localStorage.getItem(key)!);
const partyStamp = () => getCampaignStamps('default').party;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(STORAGE_KEYS.heroes, JSON.stringify([mira(20)]));
  render(<RosterProvider><Peek /></RosterProvider>);
});
afterEach(cleanup);

describe('the rosters and storage', () => {
  it("shows a party that came from dmOS, and doesn't write it back", () => {
    const raw = JSON.stringify([mira(12)]);
    act(() => sent(STORAGE_KEYS.heroes, [mira(12)]));
    expect(heroes.heroes[0].currHp).toBe(12);
    expect([localStorage.getItem(STORAGE_KEYS.heroes), partyStamp()]).toEqual([raw, 0]);
  });

  it('a newer party stored before the first is drawn is not overwritten by it', () => {
    act(() => {
      sent(STORAGE_KEYS.heroes, [mira(12)]);
      localStorage.setItem(STORAGE_KEYS.heroes, JSON.stringify([mira(7)]));
    });
    expect([stored(STORAGE_KEYS.heroes)[0].currHp, partyStamp()]).toEqual([7, 0]);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.heroes })));
    expect(heroes.heroes[0].currHp).toBe(7);
  });

  it('a change made here is stored and stamped, also after one came in', () => {
    act(() => sent(STORAGE_KEYS.heroes, [mira(12)]));
    act(() => heroes.setHeroes((all) => all.map((h) => ({ ...h, currHp: 3 }))));
    expect(stored(STORAGE_KEYS.heroes)[0].currHp).toBe(3);
    expect(partyStamp()).toBeGreaterThan(0);
  });

  it('the monsters go the same way', () => {
    const rat = { id: 'rat', name: 'Rat', link: '', conditions: [] } as unknown as Monster;
    act(() => {
      sent(STORAGE_KEYS.monsters, [rat]);
      localStorage.setItem(STORAGE_KEYS.monsters, JSON.stringify([rat, { ...rat, id: 'rat-2' }]));
    });
    expect(stored(STORAGE_KEYS.monsters)).toHaveLength(2);
    act(() => monsters.setMonsters([{ ...rat, name: 'Big Rat' }]));
    expect(stored(STORAGE_KEYS.monsters)[0].name).toBe('Big Rat');
  });
});

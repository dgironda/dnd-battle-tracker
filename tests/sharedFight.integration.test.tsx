/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Combatant } from '../src/types/index';
import { GlobalProvider } from '../src/hooks/optionsContext';
import { CombatProvider } from '../src/components/BattleTracker/CombatContext';
import { RosterProvider } from '../src/hooks/rosterContext';
import BattleTracker from '../src/components/BattleTracker/BattleTracker';
import type { BattleSync } from '../src/utils/LocalStorage';

/**
 * Two trackers open on one fight (utils/fightSync.ts, useSharedFight.ts). This
 * page is one of them; the other is played by writing its snapshot to storage
 * and sending the storage event a browser sends every other tab.
 */

/** Storage that counts writes, by key. */
function memoryStorage() {
  const map = new Map<string, string>();
  const writes: string[] = [];
  return {
    writes,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void (writes.push(key), map.set(key, value)),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
  };
}
let memory: ReturnType<typeof memoryStorage>;

const who = (id: string, initiative: number, over: Partial<Combatant> = {}): Combatant => ({
  id, name: id, link: '', type: 'monster', currHp: 20, maxHp: 20, tHp: 0, initiative, init: 0,
  action: false, bonus: false, move: false, reaction: false, conditions: [], deathsaves: [],
  ac: 12, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, pp: 10, ...over,
});
const ALDRIC = who('Aldric', 20);
const BRANNOC = who('Brannoc', 15);
const SPENT = { action: true, bonus: true, move: true };

const start = (combatants: Combatant[], turnIndex = 0) => {
  memory.setItem('storedCombatants', JSON.stringify(combatants));
  memory.setItem('currentTurnIndex', String(turnIndex));
  render(<GlobalProvider><RosterProvider><CombatProvider><BattleTracker /></CombatProvider></RosterProvider></GlobalProvider>);
  act(() => void vi.advanceTimersByTime(200));
  memory.writes.length = 0;
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const box = (id: string, key: string) => document.getElementById(`${id}-${key}`) as HTMLInputElement;
const tick = (id: string, ...keys: string[]) => keys.forEach((key) => fireEvent.click(box(id, key)));
const whoseTurn = () => document.querySelector('.isCurrentTurn')?.textContent ?? '';
const announced = () => memory.writes.filter((key) => key === 'battleSync').length;
const snapshot = () => JSON.parse(memory.getItem('battleSync')!) as BattleSync;
const saved = () => JSON.parse(memory.getItem('storedCombatants')!) as Combatant[];

/** The other tracker (or, without `from`, dmOS's bridge) changing the fight: its keys, then its snapshot. */
const elsewhere = (combatants: Combatant[], over: Partial<BattleSync> = {}, tell = true) => {
  const sync: BattleSync = { combatants, turnIndex: 0, round: 1, turnStartedAt: null, log: [], at: Date.now(), from: 'tracker', ...over };
  memory.setItem('storedCombatants', JSON.stringify(sync.combatants));
  memory.setItem('currentTurnIndex', String(sync.turnIndex));
  memory.setItem('battleSync', JSON.stringify(sync));
  memory.writes.length = 0;
  if (tell) act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'battleSync', newValue: JSON.stringify(sync) })));
};

describe('two trackers on one fight', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    memory = memoryStorage();
    vi.stubGlobal('localStorage', memory);
    vi.stubGlobal('alert', vi.fn());
    memory.setItem('storedHeroes', '[]');
    memory.setItem('storedMonsters', '[]');
    memory.setItem('roundNumber', '1');
    memory.setItem('appSettings', JSON.stringify({ version: 'twentyFourteen', theme: 'light', conditionReminderOn: false, currentTurnTime: true, tourReady: false }));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('says nothing for a fight only opened, and shows one it hears of without saving or announcing it again', () => {
    start([ALDRIC, BRANNOC]);
    wait(200);
    expect(announced()).toBe(0);
    elsewhere([{ ...ALDRIC, action: true }, { ...BRANNOC, currHp: 7 }]);
    wait(200);
    expect(box('Aldric', 'action').checked).toBe(true);
    expect(memory.writes.filter((key) => /Combatants|Turn|round|battle/i.test(key))).toEqual([]);
    // And builds on it: the other's tick is still there after this one's.
    tick('Aldric', 'bonus');
    wait(200);
    expect(snapshot().combatants).toMatchObject([{ action: true, bonus: true }, { currHp: 7 }]);
    expect(snapshot().from).toBe('tracker');
  });

  it('announces the third tick and the turn it passes as one', () => {
    start([{ ...ALDRIC, action: true, bonus: true }, BRANNOC]);
    tick('Aldric', 'move');
    wait(200);
    expect(whoseTurn()).toContain('Brannoc');
    expect(announced()).toBe(1);
    expect(snapshot().turnIndex).toBe(1);
  });

  it('leaves the turn to the tracker that ended it, and adds no second round heading', () => {
    start([{ ...ALDRIC, ...SPENT }, BRANNOC], 1);
    // The other still has something open over Brannoc's finished turn.
    elsewhere([{ ...ALDRIC, ...SPENT }, { ...BRANNOC, ...SPENT }], { turnIndex: 1 });
    wait(500);
    expect(whoseTurn()).toContain('Brannoc');
    const log = [{ id: 'r2', at: 1, kind: 'round', round: 2 }] as unknown as BattleSync['log'];
    elsewhere([ALDRIC, BRANNOC], { round: 2, log });
    wait(500);
    expect(whoseTurn()).toContain('Aldric');
    tick('Aldric', 'action');
    wait(200);
    expect(snapshot().log.filter((entry) => entry.kind === 'round')).toHaveLength(1);
  });

  it('sees a change of dmOS’s through, which has no tracker of its own', () => {
    start([ALDRIC, BRANNOC]);
    elsewhere([{ ...ALDRIC, ...SPENT }, BRANNOC], { from: undefined });
    wait(200);
    expect(whoseTurn()).toContain('Brannoc');
    expect(snapshot()).toMatchObject({ turnIndex: 1, from: 'tracker' });
  });

  it('announces a change made just before the tab closes, once', () => {
    start([ALDRIC, BRANNOC]);
    tick('Aldric', 'action');
    expect(announced()).toBe(0);
    window.dispatchEvent(new Event('pagehide'));
    expect(snapshot().combatants[0].action).toBe(true);
    wait(200);
    expect(announced()).toBe(1);
  });

  it('saves the fight it hears of when its own change, not yet announced, was saved over it', () => {
    start([ALDRIC, BRANNOC]);
    tick('Aldric', 'action');
    elsewhere([{ ...ALDRIC, currHp: 3 }, BRANNOC], {}, false);
    const theirs = memory.getItem('battleSync');
    // This tick's save landed after theirs, as it can between two tabs.
    memory.setItem('storedCombatants', JSON.stringify([{ ...ALDRIC, action: true }, BRANNOC]));
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'battleSync', newValue: theirs })));
    wait(200);
    expect(box('Aldric', 'action').checked).toBe(false);
    expect(saved()[0]).toMatchObject({ currHp: 3, action: false });
    expect(announced()).toBe(0);
  });

  it('keeps its own fight, saved whole, when it spoke after the other but heard them later', () => {
    start([ALDRIC, BRANNOC]);
    tick('Aldric', 'action');
    const earlier = Date.now();
    // The other's save lands between this one's save and its announcement.
    memory.setItem('storedCombatants', JSON.stringify([{ ...ALDRIC, currHp: 3 }, BRANNOC]));
    wait(200);
    expect(snapshot().combatants[0]).toMatchObject({ action: true, currHp: 20 });
    const crossed: BattleSync = { ...snapshot(), combatants: [{ ...ALDRIC, currHp: 3 }, BRANNOC], at: earlier };
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'battleSync', newValue: JSON.stringify(crossed) })));
    expect(box('Aldric', 'action').checked).toBe(true);
    expect(saved()[0]).toMatchObject({ action: true, currHp: 20 });
    // Far older means the computer's clock was set back, not that they crossed.
    elsewhere([{ ...ALDRIC, currHp: 4 }, BRANNOC], { at: earlier - 3_600_000 });
    expect(box('Aldric', 'action').checked).toBe(false);
  });

  it('catches up on what it slept through when it’s shown again, and only then', () => {
    start([ALDRIC, BRANNOC]);
    wait(1000);
    elsewhere([{ ...ALDRIC, action: true }, BRANNOC], {}, false);
    const shown = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(box('Aldric', 'action').checked).toBe(false);
    shown.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(box('Aldric', 'action').checked).toBe(true);
    // Nothing newer: its own later change isn't undone by looking again.
    tick('Aldric', 'bonus');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(box('Aldric', 'bonus').checked).toBe(true);
    shown.mockRestore();
  });

  it('closes the death save window it opened by itself when the save is made in the other', () => {
    const dying = who('Brannoc', 15, { type: 'hero', currHp: 0, conditions: ['Death Saves', 'Unconscious'] });
    start([{ ...ALDRIC, ...SPENT }, dying, who('Cressa', 10)], 1);
    expect(screen.getByRole('dialog').textContent).toMatch(/Success/);
    elsewhere([{ ...ALDRIC, ...SPENT }, { ...dying, ...SPENT }, who('Cressa', 10)], { turnIndex: 2 });
    wait(200);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(whoseTurn()).toContain('Cressa');
  });

  it('ignores a snapshot it can’t read', () => {
    start([ALDRIC, BRANNOC]);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'battleSync', newValue: '{half' })));
    expect(whoseTurn()).toContain('Aldric');
  });
});

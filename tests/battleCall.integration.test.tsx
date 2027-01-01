/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Combatant, Hero } from '../src/types/index';
import { handleRequest } from '../src/bridge';
import BattleTracker from '../src/components/BattleTracker/BattleTracker';
import { CombatProvider } from '../src/components/BattleTracker/CombatContext';
import { GlobalProvider } from '../src/hooks/optionsContext';
import { RosterProvider } from '../src/hooks/rosterContext';
import { BATTLE_KEY, readTable, takeBattleCall } from '../src/utils/initiativeCall';
import { ACTIVE_CAMPAIGN_KEY, campaignKey, unpinCampaign } from '../src/utils/LocalStorage';

/** dmOS's "Start battle": the bridge leaves word, and the window inside dmOS opens its table for those heroes and monsters. */

const CAMPAIGN = 'sunless-vale';
const hero = (id: string, name: string, over: Partial<Hero> = {}): Hero => ({ id, name, player: '', hp: 20, maxHp: 20, currHp: 20, tHp: 0, ac: 14, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, pp: 10, init: 0, conditions: [], present: true, link: '', ...over });
const fighter = (id: string, name: string, initiative: number, over: Partial<Combatant> = {}): Combatant => ({ ...hero(id, name), type: 'hero', initiative, action: false, bonus: false, move: false, reaction: false, deathsaves: [], ...over }) as unknown as Combatant;
const foe = (id: string, name: string) => ({ id, monster: { name, hp: 7, ac: 12, init: 1 } });
const key = (name: string) => campaignKey(name as Parameters<typeof campaignKey>[0], CAMPAIGN);
const stored = <T,>(name: string): T => JSON.parse(localStorage.getItem(key(name)) ?? 'null') as T;

const ask = (heroes: unknown, monsters: unknown) => handleRequest('startBattle', { campaignId: CAMPAIGN, heroes, monsters });
/** dmOS asks while the window's open. */
const press = (heroes: string[], ...monsters: ReturnType<typeof foe>[]) => {
  expect(ask(heroes, monsters)).toEqual({ result: null });
  act(() => void window.dispatchEvent(new StorageEvent('storage', { key: BATTLE_KEY })));
};

function open(heroes: Hero[], combatants: Combatant[] = [], turnIndex = 0, round = combatants.length ? 2 : 0) {
  localStorage.setItem(key('storedHeroes'), JSON.stringify(heroes));
  localStorage.setItem(key('storedMonsters'), '[]');
  localStorage.setItem(key('storedCombatants'), JSON.stringify(combatants));
  localStorage.setItem(key('currentTurnIndex'), String(turnIndex));
  localStorage.setItem(key('roundNumber'), String(round));
  render(<GlobalProvider><RosterProvider><CombatProvider><BattleTracker /></CombatProvider></RosterProvider></GlobalProvider>);
}
const table = () => screen.findByRole('dialog', { name: 'Roll for Initiative' });
const box = (name: string) => screen.queryByLabelText(`Initiative for ${name}`) as HTMLInputElement | null;
const type = (name: string, value: string) => fireEvent.change(box(name)!, { target: { value } });
const start = () => fireEvent.click(screen.getByRole('button', { name: 'Start Battle' }));
const fight = () => stored<Combatant[]>('storedCombatants').map((c) => `${c.name} ${c.initiative} ${c.currHp}`);

beforeEach(() => {
  localStorage.clear();
  unpinCampaign();
  localStorage.setItem(ACTIVE_CAMPAIGN_KEY, JSON.stringify({ id: CAMPAIGN, name: 'The Sunless Vale' }));
  localStorage.setItem('appSettings', JSON.stringify({ version: 'twentyFourteen', theme: 'light', conditionReminderOn: false, tourReady: false, manualInitiative: false }));
  window.history.replaceState(null, '', '/?host=dmos');
});

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
  unpinCampaign();
});

describe('what the bridge takes', () => {
  it('hero ids, and 1 to 100 monsters each with an id and a name', () => {
    for (const [heroes, monsters] of [['ara', [foe('m', 'Mudling')]], [[7], [foe('m', 'Mudling')]], [['ara'], []], [['ara'], 'Mudling'], [['ara'], [{ monster: { name: 'Mudling' } }]], [['ara'], [foe('m', ' ')]], [['ara'], [null]], [['ara'], Array.from({ length: 101 }, (_, i) => foe(`m${i}`, 'Mudling'))]])
      expect(ask(heroes, monsters)).toHaveProperty('error');
    expect(localStorage.getItem(BATTLE_KEY)).toBeNull();
  });

  it('is taken once, only in its own campaign, and not when it is old', () => {
    ask(['ara'], [foe('m', 'Mudling')]);
    localStorage.setItem(ACTIVE_CAMPAIGN_KEY, JSON.stringify({ id: 'other', name: 'Other' }));
    expect(takeBattleCall()).toBeNull();
    localStorage.setItem(ACTIVE_CAMPAIGN_KEY, JSON.stringify({ id: CAMPAIGN, name: 'The Sunless Vale' }));
    expect(takeBattleCall()).toMatchObject({ heroes: ['ara'], monsters: [{ id: 'm', name: 'Mudling', currHp: 7 }] });
    expect(takeBattleCall()).toBeNull();
    ask(['ara'], [foe('m', 'Mudling')]);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
    expect(takeBattleCall()).toBeNull();
  });
});

describe('a battle of its own', () => {
  it("asked just before the window opened: the heroes named, as hurt as they are, and dmOS's ids for the monsters", async () => {
    ask(['ara', 'bo'], [foe('m1', 'Mudling')]);
    // Bo isn't marked ready here: dmOS named them, and that's what counts. Cy is ready, and wasn't named.
    open([hero('ara', 'Ara', { currHp: 11, conditions: ['Poisoned'] }), hero('bo', 'Bo', { present: false }), hero('cy', 'Cy')]);
    await table();
    expect([!!box('Ara'), !!box('Bo'), !!box('Cy'), !!box('Mudling')]).toEqual([true, true, false, true]);
    type('Ara', '9');
    type('Bo', '4');
    type('Mudling', '15');
    start();
    await waitFor(() => expect(fight()).toEqual(['Mudling 15 7', 'Ara 9 11', 'Bo 4 20']));
    const [mudling, ara] = stored<Combatant[]>('storedCombatants');
    expect([mudling.id, ara.conditions]).toEqual(['m1', ['Poisoned']]);
  });

  it('pressed twice, it is the same table: totals stay, and it says it opened only once', async () => {
    open([hero('ara', 'Ara')]);
    press(['ara'], foe('m1', 'Mudling'));
    await table();
    type('Ara', '17');
    const opened = readTable()!.at;
    vi.spyOn(Date, 'now').mockReturnValue(opened + 5000);
    press(['ara'], foe('m1', 'Mudling'), foe('m2', 'Ogre'));
    await waitFor(() => expect(box('Ogre')).not.toBeNull());
    expect([box('Ara')!.value, readTable()!.at, readTable()!.open]).toEqual(['17', opened, true]);
    expect(screen.getAllByRole('dialog', { name: 'Roll for Initiative' })).toHaveLength(1);
  });

  it("isn't taken by a window that is not in dmOS", () => {
    window.history.replaceState(null, '', '/');
    open([hero('ara', 'Ara')]);
    press(['ara'], foe('m1', 'Mudling'));
    expect(screen.queryByRole('dialog', { name: 'Roll for Initiative' })).toBeNull();
    expect(localStorage.getItem(BATTLE_KEY)).not.toBeNull();
  });
});

describe('with a fight already there', () => {
  const ON = [fighter('ara', 'Ara', 18, { currHp: 6 }), fighter('old', 'Ogre', 10, { type: 'monster' })];
  const HEROES = [hero('ara', 'Ara'), hero('bo', 'Bo', { currHp: 13 })];

  it('still fought: only newcomers are at the table, the turn stays where it is, and the round goes on', async () => {
    open(HEROES, ON, 1);
    press(['ara', 'bo'], foe('m1', 'Mudling'));
    await table();
    expect([!!box('Ara'), !!box('Bo'), !!box('Mudling')]).toEqual([false, true, true]);
    expect(readTable()!.heroes).toEqual(['bo']);
    type('Bo', '20');
    type('Mudling', '12');
    start();
    await waitFor(() => expect(fight()).toEqual(['Bo 20 13', 'Ara 18 6', 'Mudling 12 7', 'Ogre 10 20']));
    // It was the Ogre's turn, second of two: now fourth of four.
    expect([stored<number>('currentTurnIndex'), stored<number>('roundNumber')]).toEqual([3, 2]);
  });

  it('joined by monsters alone: nobody is asked', async () => {
    open(HEROES, ON, 0);
    press(['ara'], foe('m1', 'Mudling'));
    await table();
    expect(readTable()!.heroes).toEqual([]);
  });

  it('won but not ended: the new one takes its place', async () => {
    open(HEROES, [ON[0], { ...ON[1], currHp: 0 }], 1);
    press(['ara'], foe('m1', 'Mudling'));
    await table();
    type('Ara', '5');
    type('Mudling', '12');
    start();
    await waitFor(() => expect(fight()).toEqual(['Mudling 12 7', 'Ara 5 20']));
    expect([stored<number>('currentTurnIndex'), stored<number>('roundNumber')]).toEqual([0, 1]);
  });
});

describe('the turn timer', () => {
  it('starts with the battle, not as the table opens, and cancelling starts nothing', async () => {
    open([hero('ara', 'Ara')]);
    press(['ara'], foe('m1', 'Mudling'));
    await table();
    expect(localStorage.getItem(key('turnStartedAt'))).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Roll for Initiative' })).toBeNull());
    expect([localStorage.getItem(key('turnStartedAt')), stored('storedCombatants')]).toEqual([null, []]);
    press(['ara'], foe('m1', 'Mudling'));
    await table();
    const at = Date.now() + 9000;
    vi.spyOn(Date, 'now').mockReturnValue(at);
    start();
    await waitFor(() => expect(localStorage.getItem(key('turnStartedAt'))).toBe(String(at)));
  });
});

describe('called off', () => {
  const gone = () => waitFor(() => expect(screen.queryByRole('dialog', { name: 'Roll for Initiative' })).toBeNull());
  const callOff = (...monsters: string[]) => {
    expect(handleRequest('callOffBattle', { campaignId: CAMPAIGN, monsters })).toEqual({ result: null });
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: BATTLE_KEY })));
  };
  const openTable = async () => {
    open([hero('ara', 'Ara')]);
    press(['ara'], foe('m1', 'Mudling'), foe('m2', 'Ogre'));
    await table();
  };

  it('cancelled at the table, or with Escape: dmOS hears which monsters it needn’t wait for', async () => {
    await openTable();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel battle' }));
    await gone();
    expect(readTable()).toMatchObject({ open: false, dropped: ['m1', 'm2'] });
    press(['ara'], foe('m3', 'Wolf'));
    await table();
    fireEvent.keyDown(window, { key: 'Escape' });
    await gone();
    expect(readTable()).toMatchObject({ open: false, dropped: ['m3'] });
  });

  it('started: nothing is dropped', async () => {
    await openTable();
    for (const name of ['Ara', 'Mudling', 'Ogre']) type(name, '9');
    start();
    await waitFor(() => expect(fight()).toHaveLength(3));
    expect(readTable()!.open).toBe(false);
    expect(readTable()).not.toHaveProperty('dropped');
  });

  it('called off in dmOS: the table with those monsters closes, and no other', async () => {
    await openTable();
    callOff('elsewhere');
    expect(box('Mudling')).not.toBeNull();
    callOff('m2');
    await gone();
    expect(readTable()!.open).toBe(false);
    expect(fight()).toEqual([]);
  });

  it('called off before the window opened: no table. And never a fight that has begun', async () => {
    ask(['ara'], [foe('m1', 'Mudling')]);
    callOff('m1');
    expect(takeBattleCall()).toBeNull();
    open([hero('ara', 'Ara')], [fighter('ara', 'Ara', 18), fighter('m1', 'Mudling', 10, { type: 'monster' })]);
    callOff('m1');
    expect(fight()).toHaveLength(2);
    expect(handleRequest('callOffBattle', { campaignId: CAMPAIGN, monsters: 'm1' })).toHaveProperty('error');
  });
});

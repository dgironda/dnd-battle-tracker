// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Combatant } from '../src/types/index';
import { describeUndo, hitsTakenBack, isUndoKey, onlyHeroStats, remember, sameFight, withAlliesNow, type FightSnapshot } from '../src/utils/fightHistory';
import { describe as describeLog } from '../src/utils/battleLog';
import { passTurn } from '../src/utils/turnOrder';

/** The eraser (claude/bt-qol-dec1): what it keeps, what it says it took back, and when Ctrl+Z is its. */

const who = (id: string, over: Partial<Combatant> = {}): Combatant =>
  ({ id, name: id, type: 'monster', initiative: 10, currHp: 20, maxHp: 20, tHp: 0, conditions: [], action: false, bonus: false, move: false, reaction: false, ...over }) as Combatant;
const fight = (combatants: Combatant[], turnIndex = 0, round = 1): FightSnapshot => ({ combatants, turnIndex, round });

describe('the history', () => {
  it('keeps the newest twenty steps, oldest dropped first', () => {
    let history: FightSnapshot[] = [];
    for (let round = 1; round <= 25; round++) history = remember(history, fight([], 0, round));
    expect(history).toHaveLength(20);
    expect(history[0].round).toBe(6);
    expect(history.at(-1)?.round).toBe(25);
  });

  it('compares fights by what is in them, not by which copy', () => {
    expect(sameFight(fight([who('a')]), fight([who('a')]))).toBe(true);
    expect(sameFight(fight([who('a')]), fight([who('a', { currHp: 3 })]))).toBe(false);
    expect(sameFight(fight([who('a')], 0, 1), fight([who('a')], 0, 2))).toBe(false);
  });

  it("a hero's AC from their sheet is no step of its own; a hit is, and so is a monster's AC", () => {
    const druid = (over: Partial<Combatant>) => fight([who('Druid', { type: 'hero', ac: 11, ...over })]);
    expect(onlyHeroStats(druid({}), druid({ ac: 15 }))).toBe(true);
    expect(onlyHeroStats(druid({}), druid({ ac: 15, currHp: 14 }))).toBe(false);
    expect(onlyHeroStats(fight([who('Ogre', { ac: 11 })]), fight([who('Ogre', { ac: 12 })]))).toBe(false);
  });
});

describe("the heroes' summons, which their sheets put in and take out", () => {
  const druid = who('Druid', { type: 'hero', initiative: 15 });
  const ogre = who('Ogre', { initiative: 5 });
  const bear = who('Druid~bear', { owner: 'Druid', ac: 11 });

  it('the same fight in the order dmOS keeps it is no step, nor is a summon coming or going', () => {
    const now = fight([druid, bear, ogre]);
    expect(sameFight(now, fight([druid, ogre, bear]))).toBe(true);
    expect(sameFight(withAlliesNow(fight([druid, ogre]), now), now)).toBe(true);
    expect(sameFight(withAlliesNow(now, fight([druid, ogre])), fight([druid, ogre]))).toBe(true);
  });

  it('going back keeps the summons there now, with their numbers now, gives back what a hit took, and leaves the turn with whoever had it', () => {
    const now = fight([druid, { ...bear, ac: 13, currHp: 3 }, { ...ogre, currHp: 1 }], 2);
    const back = withAlliesNow(fight([druid, ogre], 1), now);
    expect([back.combatants.map((c) => c.id), back.turnIndex]).toEqual([['Druid', 'Druid~bear', 'Ogre'], 2]);
    expect(withAlliesNow(fight([druid, bear, ogre]), now).combatants[1]).toMatchObject({ ac: 13, currHp: 20 });
    expect(withAlliesNow(fight([ogre]), now).combatants.map((c) => c.id)).toEqual(['Ogre']);
  });
});

it("a hero's hit taken back is told as a hit of 0; a monster's, or one still landed, isn't", () => {
  const hit = (at: number) => ({ lastHit: { amount: 7, crit: false, at } });
  const [mira, tobin] = ['Mira', 'Tobin'].map((id) => who(id, { type: 'hero', ...hit(1) }));
  const back = hitsTakenBack(fight([{ ...mira, ...hit(5) }, tobin, who('Ogre', hit(5))]), fight([mira, tobin, who('Ogre')]), 9);
  expect(back.combatants.map((c) => c.lastHit)).toEqual([{ amount: 0, crit: false, at: 9 }, tobin.lastHit, undefined]);
});

describe('what an undo says it took back', () => {
  const now = (over: Partial<Combatant>) => fight([who('Goblin 1', over)]);
  const before = fight([who('Goblin 1')]);

  it("hit points, by what they go back to", () => {
    expect(describeUndo(now({ currHp: 13 }), before)).toBe("Goblin 1's HP back to 20");
    expect(describeUndo(now({ tHp: 5 }), before)).toBe("Goblin 1's HP back to 20");
  });

  it('conditions, ticks, initiative, or anything else by name', () => {
    expect(describeUndo(now({ conditions: ['Prone'] }), before)).toBe("Goblin 1's conditions");
    expect(describeUndo(now({ reaction: true }), before)).toBe("Goblin 1's ticks");
    expect(describeUndo(now({ initiative: 3 }), before)).toBe("Goblin 1's initiative");
    expect(describeUndo(now({ legendaryUsed: 1 }), before)).toBe('Goblin 1');
  });

  it('someone joining or leaving, and the turn', () => {
    expect(describeUndo(fight([who('Goblin 1'), who('Ogre')]), before)).toBe('Ogre joining');
    expect(describeUndo(fight([]), before)).toBe('Goblin 1 leaving');
    expect(describeUndo(fight([who('Goblin 1')], 1, 1), before)).toBe('the turn');
  });

  it('three at most, then "and more"; nothing when nothing changed', () => {
    const many = fight(['a', 'b', 'c', 'd'].map((id) => who(id, { currHp: 1 })), 1);
    const was = fight(['a', 'b', 'c', 'd'].map((id) => who(id)));
    expect(describeUndo(many, was)).toBe("a's HP back to 20, b's HP back to 20, c's HP back to 20 and more");
    expect(describeUndo(before, before)).toBe('');
  });

  it('reads in the battle log', () => {
    const entry = { id: 'x', at: 1, kind: 'undone', name: '', round: 1 } as const;
    expect(describeLog({ ...entry, detail: "Goblin 1's HP back to 20" })).toBe("Undone: Goblin 1's HP back to 20");
    expect(describeLog(entry)).toBe('Undid the last change');
  });
});

describe('Ctrl+Z for the fight', () => {
  const press = (target: EventTarget | null, keys: Partial<KeyboardEventInit> = {}) => {
    const e = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, ...keys });
    Object.defineProperty(e, 'target', { value: target });
    return isUndoKey(e);
  };
  const input = (type: string) => Object.assign(document.createElement('input'), { type });

  it('Ctrl+Z or Cmd+Z, on the page or a ticked box', () => {
    expect(press(document.body)).toBe(true);
    expect(press(document.body, { ctrlKey: false, metaKey: true })).toBe(true);
    expect(press(document.body, { key: 'Z' })).toBe(true);
    expect(press(input('checkbox'))).toBe(true);
  });

  it("not in a field you type into, where it's the field's own undo", () => {
    expect(press(input('text'))).toBe(false);
    expect(press(input('number'))).toBe(false);
    expect(press(document.createElement('textarea'))).toBe(false);
    expect(press(document.createElement('select'))).toBe(false);
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(press(editable)).toBe(false);
  });

  it('not redo, not Alt, not a plain z', () => {
    expect(press(document.body, { shiftKey: true })).toBe(false);
    expect(press(document.body, { altKey: true })).toBe(false);
    expect(press(document.body, { ctrlKey: false })).toBe(false);
    expect(press(document.body, { key: 'y' })).toBe(false);
  });
});

describe('legendary actions', () => {
  it("come back when the monster's own turn starts, and only then", () => {
    const spent = [who('dragon', { legendaryUsed: 2 }), who('wyvern', { legendaryUsed: 1 }), who('mira', { type: 'hero' } as Partial<Combatant>)];
    const after = Object.fromEntries(passTurn(spent, 'dragon', false).map((c) => [c.id, c.legendaryUsed]));
    expect(after).toEqual({ dragon: 0, wyvern: 1, mira: undefined });
  });

  it('a new round alone gives none back', () => {
    const after = passTurn([who('dragon', { legendaryUsed: 3 }), who('mira')], 'mira', true);
    expect(after.find((c) => c.id === 'dragon')?.legendaryUsed).toBe(3);
  });
});

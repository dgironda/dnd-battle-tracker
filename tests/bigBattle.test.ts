import { describe, expect, it } from 'vitest';
import type { Combatant } from '../src/types/index';
import { hitCombatant, hurtBy } from '../src/utils/damage';
import { passTurn } from '../src/utils/turnOrder';

/** From the big battle test: a 2014 Wild Shape's own hit points take a hit first, and the dead only miss turns. dmOS's bigBattle.test.ts has the same damage numbers. */

const one = (id: string, over: Partial<Combatant> = {}): Combatant =>
  ({ id, name: id, type: 'hero', currHp: 50, maxHp: 50, tHp: 0, initiative: 10, conditions: [], deathsaves: [], action: false, bonus: false, move: false, ...over }) as Combatant;
const bear = { name: 'Brown Bear', ac: 11, hp: 34, maxHp: 34 };

describe('a hit on a druid in a 2014 Wild Shape', () => {
  it('comes off temp HP, then the beast, and only what is left off the druid', () => {
    const druid = one('Fern', { tHp: 5, form: bear });
    const scratched = hitCombatant(druid, 15, false).updated;
    expect(scratched).toMatchObject({ tHp: 0, currHp: 50, form: { hp: 24 } });
    const broken = hitCombatant(druid, 45, false).updated;
    expect(broken).toMatchObject({ tHp: 0, currHp: 44 });
    expect(broken.form).toBeUndefined();
    expect(hurtBy(druid, 45, broken)).toEqual([{ who: 'Fern (Brown Bear)', amount: 34, from: 34, to: 0 }, { who: 'Fern', amount: 6, from: 50, to: 44 }]);
  });

  it("a 2024 form has no hit points of its own: the druid's go", () => {
    expect(hitCombatant(one('Fern', { form: { ...bear, hp: null, maxHp: null } }), 15, false).updated).toMatchObject({ currHp: 35, form: { name: 'Brown Bear' } });
  });
});

describe('the dead in the turn order', () => {
  const acted = { action: true, bonus: true, move: true };
  const done = (list: Combatant[]) => list.find((c) => c.id === 'ogre')!.action;
  const order = (over: Partial<Combatant>) => [one('mira', { initiative: 15 }), one('ogre', { initiative: 12, conditions: ['Dead'], ...over }), one('goblin', { initiative: 8 })];

  it('one passed over has had their turn, so brought back they wait for the next round', () => {
    expect(done(passTurn(order({}), 'goblin', false))).toBe(true);
  });

  it('one whose place is still to come keeps their turn, and a new round gives it back', () => {
    expect(done(passTurn(order({ initiative: 5 }), 'goblin', false))).toBe(false);
    expect(done(passTurn(order(acted), 'mira', true))).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import book2014 from '../src/assets/statblocks/2014.json';
import book2024 from '../src/assets/statblocks/2024.json';
import { damageNote, rechargeActions, statBlockKey, typedDamage, type StatBlock } from '../src/utils/statBlocks';

/** SRD stat blocks (claude/bt-qol-dec1): finding a monster's block, and damage against its resistances. */

const book = book2014 as unknown as Record<string, StatBlock>;
const dragon = book['adult red dragon'];
const werewolf = book.werewolf;
const skeleton = book.skeleton;

describe("finding a monster's stat block", () => {
  it("by its bestiary link's name, whatever the row is called", () => {
    expect(statBlockKey('https://5e.tools/bestiary.html#goblin_mm', 'Snarl the Goblin', '2024')).toEqual({ edition: '2014', key: 'goblin' });
    expect(statBlockKey('https://5e.tools/bestiary.html#adult%20red%20dragon_mm', 'Adult Red Dragon 2', '2014')).toEqual({ edition: '2014', key: 'adult red dragon' });
  });

  it("tells the 2024 books by their x sources", () => {
    expect(statBlockKey('https://5e.tools/bestiary.html#goblin%20warrior_xmm', 'Goblin 1', '2014')).toEqual({ edition: '2024', key: 'goblin warrior' });
    expect(statBlockKey('https://5e.tools/bestiary.html#Adult%20Red%20Dragon_XMM', 'x', '2014').edition).toBe('2024');
  });

  it('with no source in the link, uses the edition in Options', () => {
    expect(statBlockKey('https://5e.tools/bestiary.html#ogre', 'Ogre', '2024')).toEqual({ edition: '2024', key: 'ogre' });
  });

  it('with no link, or one that is not the bestiary, by name with its number taken off', () => {
    expect(statBlockKey(undefined, 'Goblin 3', '2014')).toEqual({ edition: '2014', key: 'goblin' });
    expect(statBlockKey('', '  Owlbear 12', '2024')).toEqual({ edition: '2024', key: 'owlbear' });
    expect(statBlockKey('https://example.com/goblin#x_mm', 'Bandit Captain', '2014')).toEqual({ edition: '2014', key: 'bandit captain' });
  });

  it('finds the SRD blocks under the keys the bestiaries link to', () => {
    expect(book[statBlockKey('https://5e.tools/bestiary.html#adult%20red%20dragon_mm', '', '2014').key]).toBe(dragon);
    const { key } = statBlockKey('https://5e.tools/bestiary.html#goblin%20warrior_xmm', '', '2014');
    expect((book2024 as Record<string, unknown>)[key]).toBeDefined();
  });
});

describe('typed damage', () => {
  it('immune: none lands', () => {
    expect(typedDamage(30, 'fire', dragon)).toEqual({ amount: 0, why: 'ignored: immune to fire' });
  });

  it('resistant: halved, rounded down, and a printed condition is shown', () => {
    expect(typedDamage(9, 'slashing', { ...werewolf, immune: [], resist: werewolf.immune })).toEqual({
      amount: 4,
      why: "halved: resistant to slashing (from nonmagical weapons that aren't silvered)",
    });
  });

  it('a conditional immunity still applies, and says so, so the DM can pick no type', () => {
    expect(typedDamage(12, 'piercing', werewolf)).toEqual({
      amount: 0,
      why: "ignored: immune to piercing (from nonmagical weapons that aren't silvered)",
    });
  });

  it('vulnerable: doubled', () => {
    expect(typedDamage(7, 'bludgeoning', skeleton)).toEqual({ amount: 14, why: 'doubled: vulnerable to bludgeoning' });
  });

  it('resistant and vulnerable: they cancel', () => {
    expect(typedDamage(10, 'cold', { ...dragon, immune: [], resist: ['cold'], vuln: ['cold'] }).amount).toBe(10);
  });

  it('no type, no block, nothing to say, or no damage: as typed', () => {
    expect(typedDamage(10, '', dragon)).toEqual({ amount: 10, why: '' });
    expect(typedDamage(10, 'fire', null)).toEqual({ amount: 10, why: '' });
    expect(typedDamage(10, 'cold', dragon)).toEqual({ amount: 10, why: '' });
    expect(typedDamage(0, 'fire', dragon)).toEqual({ amount: 0, why: '' });
  });

  it("poison damage isn't the Poisoned condition", () => {
    expect(damageNote('poison', skeleton)).toBe('immune');
    expect(damageNote('poison', { ...skeleton, immune: [], condImmune: ['Poisoned'] })).toBe('');
  });

  it('notes what each type does, for the picker', () => {
    expect(damageNote('fire', dragon)).toBe('immune');
    expect(damageNote('bludgeoning', skeleton)).toBe('vulnerable');
    expect(damageNote('slashing', { ...werewolf, immune: [], resist: werewolf.immune })).toBe('resists');
    expect(damageNote('fire', null)).toBe('');
  });
});

describe('recharge actions', () => {
  it("are the block's actions with a recharge, with the roll that brings them back", () => {
    expect(rechargeActions(dragon).map((a) => [a.n, a.r])).toEqual([['Fire Breath', 5]]);
    expect(rechargeActions(book.goblin)).toEqual([]);
    expect(rechargeActions(null)).toEqual([]);
  });
});

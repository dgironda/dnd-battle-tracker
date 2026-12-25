/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { booksFor, MONSTER_BOOKS, OPEN_BOOKS, openBookUrl } from '../src/monsters/books';
import { monstersIn, monstersOf } from '../src/monsters/fromFile';
import { fromOpen5e } from '../src/monsters/fromOpen5e';
import type { StatBlock } from '../src/utils/statBlocks';

/**
 * More Monsters' whole books, read from Open5e's data. Each record here is
 * shaped as Open5e writes one (lists kept as text, "False" or "null" for
 * nothing); the wordings are the shapes found across the 2,885 real ones,
 * which are too big to keep here.
 */

const [BOOK] = OPEN_BOOKS.filter((b) => b.id === 'open:tob3');
type Said = [string, string][];
const listed = (said: Said) => JSON.stringify(said.map(([name, desc]) => ({ name, desc })));

const record = (more: Record<string, unknown> = {}) => ({
  name: 'Bog Knight', size: 'Large', type: 'Undead', subtype: '', alignment: 'neutral evil',
  armor_class: 17, armor_desc: 'plate scraps', hit_points: 126, hit_dice: '11d12+55', speed_json: '{"walk": 40, "bur.": 10, "fly": 60, "hover": true}',
  strength: 20, dexterity: 10, constitution: 20, intelligence: 9, wisdom: 14, charisma: 8,
  strength_save: 9, dexterity_save: null, constitution_save: 5, perception: 5, skills_json: '{"perception": 5, "sleight of hand": 3}',
  damage_vulnerabilities: '', damage_resistances: 'cold,fire', damage_immunities: 'poison, paralyzed', condition_immunities: 'charmed, poisoned',
  senses: "darkvision 60', passive Perception 15", languages: 'False', challenge_rating: '1/2',
  special_abilities_json: '[]', actions_json: '[]', bonus_actions_json: 'null', reactions_json: '""', legendary_actions_json: 'null', legendary_desc: '',
  ...more,
});
const read = (more: Record<string, unknown> = {}, taken: string[] = []) =>
  fromOpen5e([{ model: 'api.monster', fields: record(more) }], BOOK, '2014', new Set(taken))[0];
const blockOf = (more: Record<string, unknown>) => read(more).block as StatBlock;
/** How one action comes out. */
const action = (desc: string) => blockOf({ actions_json: listed([['It', desc]]) }).actions![0].d;

afterEach(() => vi.unstubAllGlobals());

describe("an open book's monster", () => {
  it('has its numbers, its lines and its credit', () => {
    const { row, block } = read({ actions_json: listed([['Slam', 'It slams.']]) });
    expect(row).toMatchObject({ name: 'Bog Knight', hp: 126, ac: 17, str: 20, cr: '1/2', pp: 15, book: 'ToB 3' });
    expect(row.credit).toBe('Tome of Beasts 3 © 2022 Open Design LLC, OGL 1.0a');
    expect(block).toMatchObject({
      size: 'Large', type: 'undead', alignment: 'neutral evil', ac: '17 (plate scraps)', hp: '126 (11d12 + 55)',
      speed: '40 ft., burrow 10 ft., fly 60 ft. (hover)', senses: 'darkvision 60 ft., passive Perception 15', languages: '—',
      saves: 'Str +9', skills: 'Perception +5, Sleight Of Hand +3', resist: ['cold', 'fire'],
      from: 'Tome of Beasts 3', credit: row.credit,
    });
    // A condition among the damage goes with the conditions.
    expect([block?.immune, block?.condImmune]).toEqual([['poison'], ['Charmed', 'Poisoned', 'Paralyzed']]);
  });

  it("takes passive Perception from the perception field in the book that keeps it there, and Wisdom's bare modifier for no skill", () => {
    expect(read({ senses: 'darkvision 60 ft.', perception: 20, skills_json: 'null' }).row.pp).toBe(20);
    const bare = { perception: 2, skills_json: '{"perception": 2}', actions_json: listed([['A', 'B']]) };
    expect(blockOf(bare).skills).toBe('Perception +5');
    expect(blockOf({ ...bare, senses: 'passive Perception 12' }).skills).toBeUndefined();
  });

  it('is named after its book when the free rules have one of the name', () => {
    const { row } = read({ name: 'Goblin' }, ['goblin']);
    expect(row.name).toBe('Goblin (ToB 3)');
    expect(row.link).toContain(encodeURIComponent('Goblin (ToB 3)'));
  });

  it('is left out without a name or hit points, and rubbish gives nothing', () => {
    const good = { fields: record() };
    expect(fromOpen5e([good, { fields: record({ hit_points: null }) }, { fields: record({ name: '' }) }, null, 3, {}], BOOK, '2014', new Set())).toHaveLength(1);
    expect(fromOpen5e({ detail: 'Not found' }, BOOK, '2014', new Set())).toEqual([]);
    expect(read({ actions_json: '[{"name": "Cut o', speed_json: 'fast' }).row.name).toBe('Bog Knight');
  });
});

describe('the note form, in full', () => {
  it.each([
    ['a melee attack without its reach or hit said',
      'Melee Weapon Attack: +8 to hit, 10 ft., one target, 18 (3d8+5) slashing damage and target: DC 16 Str save or be knocked prone.',
      'Melee Weapon Attack: +8 to hit, reach 10 ft., one target. Hit: 18 (3d8+5) slashing damage and target must succeed on a DC 16 Strength saving throw or be knocked prone.'],
    ['a ranged one',
      "Ranged Weapon Attack: +4 to hit, 30/120', one target, 5 (1d6+2) piercing.",
      'Ranged Weapon Attack: +4 to hit, range 30/120 ft., one target. Hit: 5 (1d6+2) piercing damage.'],
    ['one thrown or swung, with more damage',
      'Melee or Ranged Weapon Attack: +5 to hit 5 ft. or range 20/60 ft., 1 tgt, 6 (1d6+3) piercing damage + 7 (2d6) lightning.',
      'Melee or Ranged Weapon Attack: +5 to hit, reach 5 ft. or range 20/60 ft., one target. Hit: 6 (1d6+3) piercing damage plus 7 (2d6) lightning damage.'],
    ['a full stop for a colon',
      'Melee Weapon Attack. +8 to hit, reach 5 ft., one target. Hit: 8 (1d6 + 5) slashing damage.',
      'Melee Weapon Attack: +8 to hit, reach 5 ft., one target. Hit: 8 (1d6 + 5) slashing damage.'],
    ['a breath',
      'Fire in a 30 ft. line. Each creature in the line: 27 (5d10) fire (DC 16 Dex half).',
      'Fire in a 30 ft. line. Each creature in the line must make a DC 16 Dexterity saving throw, taking 27 (5d10) fire damage on a failed save, or half as much damage on a successful one.'],
    ['a breath of two kinds',
      'Each creature in it: 27 (5d10) piercing damage and 9 (2d8) acid (DC 13 Con half).',
      'Each creature in it must make a DC 13 Constitution saving throw, taking 27 (5d10) piercing damage and 9 (2d8) acid damage on a failed save, or half as much damage on a successful one.'],
    ['a successful save asked for',
      'The target must make a successful DC 14 Constitution saving throw or become diseased.',
      'The target must succeed on a DC 14 Constitution saving throw or become diseased.'],
    ['short words and marks', 'Has **advantage** w/B/P/S weapons<br>in 5 ft &amp; more', 'Has advantage with bludgeoning, piercing, and slashing weapons\nin 5 ft. & more'],
  ])('%s', (_, short, full) => expect(action(short)).toBe(full));

  it("leaves a book's own full wording as it is", () => {
    const printed = 'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) slashing damage, or 11 (2d8 + 2) with two hands, and it is grappled (escape DC 13).';
    expect(action(printed)).toBe(printed);
  });

  it('counts uses and recharges, those cut off mid-bracket included', () => {
    const { actions } = blockOf({
      actions_json: listed([['Roar (3/Day', 'a'], ['Breath (Recharge 5-6)', 'b'], ['Curse (1/Day, Bloodied)', 'c'], ['Howl (Recharge: Short/Long Rest)', 'd'], ['Fume (Wolf Form, Recharge 6)', 'e']]),
    });
    expect(actions).toMatchObject([{ u: 3 }, { n: 'Breath', r: 5 }, { u: 1 }, { rest: true }, { r: 6 }]);
  });

  it('says what legendary actions cost, keeps how many when it is not three, and counts Legendary Resistance', () => {
    const legendary = { legendary_actions_json: listed([['Move', 'It moves.'], ['Stomp (2)', 'It stomps.']]), special_abilities_json: listed([['Legendary Resistance (2/Day)', 'It succeeds.']]) };
    const three = blockOf({ ...legendary, legendary_desc: 'The knight can take 3 legendary actions, choosing below.' });
    expect(three.legendary?.map((e) => e.n)).toEqual(['Move', 'Stomp (Costs 2 Actions)']);
    expect(three.legendaryResist).toBe(2);
    expect(blockOf({ ...legendary, legendary_desc: 'The knight can take 1 legendary action.' }).legendary?.[0].n).toBe('How many');
  });

  it('puts an attack found among the traits with the actions, and a stray last sentence back where it was cut from', () => {
    const { traits, actions } = blockOf({
      special_abilities_json: listed([['Claw', 'Melee Weapon Attack: +3 to hit, reach 5 ft., one target. Hit: 4 (1d6 + 1) slashing damage.'], ['Curse', 'It is cursed.'], ['Only remove curse ends it', '']]),
    });
    expect(actions?.map((a) => a.n)).toEqual(['Claw']);
    expect(traits).toEqual([{ n: 'Curse', d: 'It is cursed. Only remove curse ends it.' }]);
  });
});

describe('the whole books', () => {
  it('come for either edition, beside both editions\' free monsters, the newest last', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      new Response(JSON.stringify([{ fields: record({ name: 'Goblin Warrior' }) }, { fields: record({ name: `Of ${url.split('/').at(-2)}` }) }])),
    );
    const names = async (edition: '2014' | '2024') => (await monstersOf(new Set(['open:bfrd', 'open:tob']), edition)).map((b) => [b.id, b.edition, ...b.monsters.map((m) => m.row.name)]);
    for (const edition of ['2014', '2024'] as const) {
      expect(await names(edition)).toEqual([
        ['open:tob', edition, 'Goblin Warrior (ToB 2016)', 'Of tob'],
        ['open:bfrd', edition, 'Goblin Warrior (Black Flag)', 'Of blackflag'],
      ]);
    }
  });

  it('are fetched from one fixed commit, under ids no other book has', () => {
    for (const edition of ['2014', '2024'] as const) {
      const ids = booksFor(edition).map((b) => b.id);
      expect(new Set(ids).size).toBe(MONSTER_BOOKS[edition].length + OPEN_BOOKS.length);
    }
    for (const book of OPEN_BOOKS) expect(openBookUrl(book)).toMatch(/^https:\/\/raw\.githubusercontent\.com\/open5e\/open5e-api\/[0-9a-f]{40}\/data\/v1\/[\w-]+\/Monster\.json$/);
  });

  /* Their licenses allow them here only with this page, and with a credit wherever they show. */
  it('each have a credit, and their place on the license page', () => {
    const page = readFileSync(join(import.meta.dirname, '../public/monster-licenses.html'), 'utf8').replace(/&rsquo;/g, "'").replace(/\s+/g, ' ');
    for (const book of OPEN_BOOKS) {
      expect(page, book.name).toContain(book.name);
      expect(book.credit).toMatch(/^© .+, (OGL 1\.0a|ORC License)$/);
    }
    expect(page).toContain('15. COPYRIGHT NOTICE');
  });
});

it("a file's own book column names each monster's book, and the file the rest", async () => {
  const { added } = await monstersIn(new File(['Name,HP,Book\nA,1,My Zine\nB,2,'], 'mine.csv'), '2014');
  expect(added.monsters.map((m) => m.row.book)).toEqual(['My Zine', 'mine.csv']);
});

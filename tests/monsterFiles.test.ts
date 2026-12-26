/** @vitest-environment jsdom */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { comesWith } from '../src/monsters/bestiary';
import { MONSTER_BOOKS } from '../src/monsters/books';
import { fileFrom, monstersIn, monstersOf, rawLink } from '../src/monsters/fromFile';
import { creaturesIn } from '../src/monsters/readScript';
import type { Edition } from '../src/monsters/shelf';

/**
 * More Monsters: reading a DM's own file or link, and the books on GitHub.
 * Whatever somebody's file has in it, it's read and never run, and what it
 * hasn't got is left out rather than guessed at.
 */

const reads = (name: string, text: string, edition: Edition = '2014') => monstersIn(new File([text], name), edition);
const rows = async (name: string, text: string) => (await reads(name, text)).added.monsters.map((m) => m.row);

afterEach(() => vi.unstubAllGlobals());

/** What a fetch came to, or why it failed, with every wait before a further try passed. */
async function waited<T>(work: () => Promise<T>): Promise<T | string> {
  vi.useFakeTimers();
  const done = work().catch((e: Error) => e.message);
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  return done;
}

describe('an MPMB add-on script', () => {
  const WOLF = `
    var iFileName = "mine.js"; RequiredSheetVersion("13.0.6");
    CreatureList["moon wolf"] = {
      name : "Moon Wolf", size : 3, type : "Monstrosity", alignment : "Neutral",
      ac : 14, hp : 22, hd : [4, 8], speed : "40 ft", scores : [16, 14, 12, 5, 12, 8],
      saves : ["", 4, "", "", "", ""], skills : { "perception" : 5 }, senses : "Darkvision 60 ft",
      passivePerception : 15, languages : "", challengeRating : "1/2", proficiencyBonus : 2,
      damage_resistances : "cold; bludgeoning, piercing, and slashing from nonmagical attacks",
      condition_immunities : "charmed",
      attacks : [{ name : "Bite", ability : 1, damage : [2, 6, "piercing"], range : "Melee (5 ft)",
        description : "Target must make a DC 13 Strength save or be knocked prone" }],
      traits : [{ name : "Moon Howl (Recharge 5-6)", description : "The " + "[THIS]" + " howls." }],
    };`;

  it('gives the numbers, and a block worded as the book would word it', async () => {
    const [{ row, block }] = (await reads('mine.js', WOLF)).added.monsters;
    expect(row).toMatchObject({ name: 'Moon Wolf', hp: 22, ac: 14, str: 16, dex: 14, pp: 15, init: 2, cr: '1/2', book: 'mine.js' });
    expect(block).toMatchObject({
      hp: '22 (4d8)',
      saves: 'Dex +4',
      skills: 'Perception +5',
      resist: ['cold', 'bludgeoning, piercing, and slashing from nonmagical attacks'],
      condImmune: ['Charmed'],
      traits: [{ n: 'Moon Howl', d: 'The moon wolf howls.', r: 5 }],
    });
    expect(block?.actions?.[0].d).toBe(
      'Melee Weapon Attack: +5 to hit, reach 5 ft., one target. Hit: 10 (2d6 + 3) piercing damage. Target must make a DC 13 Strength save or be knocked prone.',
    );
  });

  it('runs nothing, and leaves out what it would have to run to know', () => {
    const [creature] = creaturesIn(`
      globalThis.ranIt = 1;
      (function () { globalThis.ranIt = 2; })();
      CreatureList["x"] = {
        name : "Imp", hp : 10, ac : (globalThis.ranIt = 3), get speed() { globalThis.ranIt = 4; return "x"; },
        ["type"] : "fiend", __proto__ : { cr : 5 }, constructor : "just a word",
        senses : \`\${globalThis.ranIt = 5}\`, languages : fetch("https://example.com/"), eval : function () { return 1; },
      };`);
    expect((globalThis as { ranIt?: number }).ranIt).toBeUndefined();
    expect(creature).toMatchObject({ name: 'Imp', hp: 10, constructor: 'just a word' });
    for (const field of ['ac', 'speed', 'type', 'senses', 'cr']) expect(creature[field]).toBeUndefined();
    expect({}).not.toHaveProperty('cr');
  });

  it('takes the good monsters from a script with odd ones in it', async () => {
    const { added, skipped } = await reads('odd.js', `
      CreatureList["none"] = { note : "no name or hit points" };
      CreatureList["odd"] = { name : "Odd", hp : 3, challengeRating : { cr : 2 }, scores : "strong", attacks : [null, 4, { name : "Poke" }], saves : 7 };
      CreatureList["odd"].hp = 900;
      if (true) { CreatureList["hidden"] = { name : "Hidden", hp : 5 }; }
      ${WOLF}`);
    expect(added.monsters.map((m) => [m.row.name, m.row.hp])).toEqual([['Odd', 3], ['Moon Wolf', 22]]);
    expect(skipped).toBe(1);
  });

  it('says so when it breaks off partway', async () => {
    await expect(reads('cut.js', WOLF.slice(0, 300))).rejects.toThrow('cut.js looks like an add-on script, but it\'s broken partway through.');
  });
});

describe('a spreadsheet saved as CSV', () => {
  it('finds the columns whatever they are called, quotes, commas and line breaks included', async () => {
    const csv = '\uFEFFMonster,Hit Points,Armor Class,STR,DEX,Challenge Rating,Notes\r\n'
      + '"Bogle, Greater","27 (5d8 + 5)",15 (hide),14 (+2),16,1/4 (50 XP),"Says ""boo""\r\nand runs"\r\n'
      + '\r\nBogle,9,,,,,\r\n,12,,,,,\r\nNo hit points,,13,,,,\r\n';
    const { added, skipped } = await reads('bogles.csv', csv);
    expect(added.monsters.map((m) => m.row)).toMatchObject([
      { name: 'Bogle, Greater', hp: 27, ac: 15, str: 14, dex: 16, init: 3, cr: '1/4' },
      { name: 'Bogle', hp: 9, ac: 10, str: 10 },
    ]);
    expect(skipped).toBe(2);
  });

  it.each([
    ['semicolons', 'Name;HP\nImp;10\nQuasit;7', '\n'],
    ['tabs', 'Name\tHP\nImp\t10\nQuasit\t7', '\n'],
    ["an old Mac's line ends", 'Name,HP\rImp,10\rQuasit,7', '\r'],
  ])('reads %s', async (_, text) => {
    expect(await rows('a.csv', text)).toMatchObject([{ name: 'Imp', hp: 10 }, { name: 'Quasit', hp: 7 }]);
  });

  it('reads on past a stray quote', async () => {
    const text = 'Name,Notes,HP\nPixie,6" tall,1\n"Ogre" the Big, "says ""hm""" ,59\nImp,"never closed,10\nQuasit,,7';
    expect(await rows('a.csv', text)).toMatchObject([{ name: 'Pixie', hp: 1 }, { name: '"Ogre" the Big', hp: 59 }, { name: 'Imp', hp: 10 }, { name: 'Quasit', hp: 7 }]);
  });

  it("knows a rating Excel took for a date, and the books' own minus sign", async () => {
    const text = 'Name,HP,CR,Init\nA,1,4-Jan,−1\nB,1,01-Feb,-2\nC,1,8-Jan,+3\nD,1,0.5,0';
    expect((await rows('a.csv', text)).map((r) => [r.cr, r.init])).toEqual([['1/4', -1], ['1/2', -2], ['1/8', 3], ['1/2', 0]]);
  });

  it('keeps numbers within what a monster can have', async () => {
    expect(await rows('a.csv', 'Name,HP,AC,Str\nBig,999999,900,400\nSmall,-4,-1,0')).toMatchObject([
      { hp: 9999, ac: 50, str: 30 },
      { hp: 1, ac: 0, str: 1 },
    ]);
  });
});

describe('JSON', () => {
  it('reads the shapes the usual tools write, mark-up and all', async () => {
    const file = {
      _meta: { sources: [{ json: 'mine' }] },
      monster: [{
        name: 'Mud Hag', size: ['M'], type: { type: 'fey', tags: ['hag'] }, alignment: ['N', 'E'],
        ac: [{ ac: 17, from: ['natural armor'] }], hp: { average: 82, formula: '11d8 + 33' }, speed: { walk: 30, fly: { number: 40, condition: '(hover)' } },
        str: 18, dex: 12, con: 16, int: 13, wis: 14, cha: 14, save: { con: '+5' }, passive: 14, cr: { cr: '3', lair: '4' },
        resist: ['cold', { resist: ['bludgeoning', 'piercing'], note: 'from nonmagical attacks', cond: true }],
        action: [{ name: 'Claws {@recharge 5}', entries: ['{@atk mw} {@hit 6} to hit. {@h}13 ({@damage 2d8 + 4}) slashing damage, {@dc 14} or {@condition prone||down}.'] }],
      }, { name: 'A copy', _copy: { name: 'Mud Hag' } }],
    };
    const { added, skipped } = await reads('hags.json', JSON.stringify(file));
    expect(added.monsters).toMatchObject([{
      row: { name: 'Mud Hag', hp: 82, ac: 17, pp: 14, cr: '3' },
      block: {
        size: 'Medium', alignment: 'neutral evil', speed: '30 ft., fly 40 ft. (hover)', saves: 'Con +5',
        resist: ['cold', 'bludgeoning, piercing from nonmagical attacks'],
        actions: [{ n: 'Claws', r: 5, d: 'Melee Weapon Attack: +6 to hit. Hit: 13 (2d8 + 4) slashing damage, DC 14 or prone.' }],
      },
    }]);
    expect(skipped).toBe(1);
  });

  it('takes a link that opens a page, and nothing that would run', async () => {
    const list = [{ name: 'A', hp: 1, link: 'javascript:alert(1)' }, { name: 'B', hp: 1, url: 'https://example.com/b' }, { name: 'C', hp: 1, link: 'n/a' }];
    expect((await rows('a.json', JSON.stringify(list))).map((r) => r.link)).toEqual([
      'https://www.dndbeyond.com/monsters?filter-search=A#2014',
      'https://example.com/b',
      'https://www.dndbeyond.com/monsters?filter-search=C#2014',
    ]);
  });

  it("looks a monster up under its own name when it brings its own block, and by the file's link when it doesn't", async () => {
    const boss = { name: 'Snarl', hp: 30, link: 'https://5e.tools/bestiary.html#goblin_xmm' };
    const list = [boss, { ...boss, actions: [{ name: 'Bite', desc: 'It bites.' }] }];
    expect((await rows('a.json', JSON.stringify(list))).map((r) => r.link)).toEqual([
      'https://www.dndbeyond.com/monsters?filter-search=goblin#2024',
      'https://www.dndbeyond.com/monsters?filter-search=Snarl#2014',
    ]);
  });

  it.each([
    ['cut.json', '[{"name":"Imp"', 'broken partway'],
    ['none.json', '{"a":1}', 'no monsters in none.json'],
    ['photo.csv', '\u0000PNG\n\u0001,,"', 'no monsters in photo.csv'],
    ['empty.csv', '', 'no monsters in empty.csv'],
  ])('says what is wrong with %s', async (name, text, words) => {
    await expect(reads(name, text)).rejects.toThrow(words);
  });
});

describe('a link', () => {
  it.each([
    ['https://github.com/me/stuff/blob/main/my%20monsters.csv?plain=1', 'https://raw.githubusercontent.com/me/stuff/main/my%20monsters.csv'],
    [' github.com/me/stuff/raw/main/a/b.js ', 'https://raw.githubusercontent.com/me/stuff/main/a/b.js'],
    ['https://raw.githubusercontent.com/me/stuff/main/b.js', 'https://raw.githubusercontent.com/me/stuff/main/b.js'],
    ['https://gist.github.com/me/abc123', 'https://gist.githubusercontent.com/me/abc123/raw'],
    ['https://github.com/me/stuff', null],
    ['https://raw.githubusercontent.com.example.com/a/b/c/d.js', null],
    ['https://example.com/monsters.csv', null],
    ['my monsters', null],
  ])('%s', (typed, file) => expect(rawLink(typed)).toBe(file));

  it('is asked for again when GitHub is busy, and of nobody else', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(new URL(url).hostname);
      return asked.length < 3 ? new Response('', { status: 503 }) : new Response('Name,HP\nImp,10');
    });
    expect(await waited(() => fileFrom('github.com/me/stuff/blob/main/imps.csv'))).toBeInstanceOf(File);
    expect(asked).toEqual(Array(3).fill('raw.githubusercontent.com'));
  });

  it('is fetched and named, or says what went wrong', async () => {
    const answers = (answer: () => Promise<Response>) => vi.stubGlobal('fetch', answer);
    const link = 'github.com/me/stuff/blob/main/my%20imps.csv';
    answers(async () => new Response('Name,HP\nImp,10'));
    expect((await fileFrom(link)).name).toBe('my imps.csv');
    const missing = vi.fn(async () => new Response('', { status: 404 }));
    answers(missing);
    await expect(fileFrom(link)).rejects.toThrow("There's no file at that link.");
    expect(missing).toHaveBeenCalledTimes(1);
    answers(async () => new Response('', { status: 429 }));
    expect(await waited(() => fileFrom(link))).toMatch('(429). Try again in a minute.');
    answers(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await waited(() => fileFrom(link))).toMatch("GitHub couldn't be reached");
    await expect(fileFrom('example.com/a.csv')).rejects.toThrow('Only a file on GitHub');
  });
});

describe('the books on GitHub', () => {
  /* The package keeps each edition in a folder of its own; without it GitHub has nothing at that address. */
  const FOLDERS = /\/[0-9a-f]{40}\/(WotC%205e\/all_WotC_5e_pub%2BUA|WotC%202024\/all_WotC_2024_published)\.js$/;
  const part = (file: string, name: string) => `// ${file}\r\nCreatureList["${name}"] = { name : "${name}", hp : 5, ac : 11 };\r\n`;

  it('gives each ticked book its own monsters, and asks for nothing with none ticked', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return FOLDERS.test(url)
        ? new Response(`var x = 1;\r\n${part('pub_20140930_MM.js', 'Peryton')}${part('ua_20150101_Test.js', 'Untested')}${part('pub_20161115_VGtM.js', 'Cow')}`)
        : new Response('', { status: 404 });
    });
    expect(await monstersOf(new Set(), '2014')).toEqual([]);
    expect(asked).toEqual([]);
    const books = await monstersOf(new Set(['v', 'm']), '2014');
    expect(books.map((b) => [b.id, b.monsters.map((m) => [m.row.name, m.row.book, m.block?.from])])).toEqual([
      ['m', [['Peryton', 'MM', 'Monster Manual']]],
      ['v', [['Cow', 'VGM', "Volo's Guide to Monsters"]]],
    ]);
    expect(await monstersOf(new Set(['mm24']), '2024')).toHaveLength(1);
  });

  it("come from jsDelivr's copy of the same commit when GitHub refuses", async () => {
    const copies: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      if (!url.startsWith('https://cdn.jsdelivr.net/gh/')) return new Response('', { status: 503 });
      copies.push(url);
      return new Response(part('pub_20140930_MM.js', 'Peryton'));
    });
    const [book] = await monstersOf(new Set(['m']), '2014');
    expect(book.monsters.map((m) => m.row.name)).toEqual(['Peryton']);
    expect(copies).toEqual([expect.stringMatching(/^https:\/\/cdn\.jsdelivr\.net\/gh\/safety-orange\/Imports-for-MPMB-s-Character-Sheet@[0-9a-f]{40}\/WotC%205e\/all_WotC_5e_pub%2BUA\.js$/)]);
  });

  it('come from the copy when GitHub never answers, and are waited for when it has begun', async () => {
    const asked: string[] = [];
    /** GitHub, starting to answer after `answer` ms and done `rest` ms later. */
    const slow = (answer: number, rest: number) =>
      vi.stubGlobal('fetch', async (url: string, { signal }: { signal: AbortSignal }) => {
        asked.push(new URL(url).hostname);
        const after = (ms: number) =>
          new Promise<void>((resolve, reject) => {
            setTimeout(resolve, ms);
            signal.addEventListener('abort', reject);
          });
        if (url.includes('jsdelivr')) return new Response(part('pub_20140930_MM.js', 'Peryton'));
        await after(answer);
        return { ok: true, status: 200, text: () => after(rest).then(() => part('pub_20140930_MM.js', 'Peryton')) };
      });
    slow(6001, 0);
    expect(await waited(() => monstersOf(new Set(['m']), '2014'))).toMatchObject([{ monsters: [{ row: { name: 'Peryton' } }] }]);
    expect(asked.splice(0)).toEqual(['raw.githubusercontent.com', 'cdn.jsdelivr.net']);
    slow(5900, 60_000);
    expect(await waited(() => monstersOf(new Set(['m']), '2014'))).toMatchObject([{ monsters: [{ row: { name: 'Peryton' } }] }]);
    expect(asked).toEqual(['raw.githubusercontent.com']);
  });

  it('are asked of both a few times before giving up, at addresses the security policy lets through', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      return new Response('', { status: 503 });
    });
    // Our own lists are loaded once, so the waits below are all there is.
    await Promise.all([comesWith('2014'), comesWith('2024')]);
    expect(await waited(() => monstersOf(new Set(['open:tob3']), '2014'))).toMatch('(503). Try again in a minute.');
    const [github, copy] = asked;
    expect(asked).toEqual(Array(4).fill([github, copy]).flat());
    expect(copy).toMatch(/^https:\/\/cdn\.jsdelivr\.net\/gh\/open5e\/open5e-api@[0-9a-f]{40}\/data\/v1\/tob3\/Monster\.json$/);
    const allowed = /^ .*connect-src ([^;]*)/m.exec(readFileSync('public/_headers', 'utf8'))![1].split(' ');
    for (const url of [github, copy]) expect(allowed.some((from) => from.startsWith('https:') && url.startsWith(from)), url).toBe(true);
  });

  it('each have an id of their own', () => {
    for (const books of Object.values(MONSTER_BOOKS)) expect(new Set(books.map((b) => b.id)).size).toBe(books.length);
  });
});

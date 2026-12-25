import { describe, expect, it } from 'vitest';
import monsters2014 from '../src/assets/2014monsters.json';
import monsters2024 from '../src/assets/2024monsters.json';
import blocks2014 from '../src/assets/statblocks/2014.json';
import blocks2024 from '../src/assets/statblocks/2024.json';
import { lookupLink } from '../src/utils/links';
import { statBlockKey } from '../src/utils/statBlocks';

/**
 * The monsters BattleTracker comes with are the SRD's and no others, each with
 * a look-up link of its own name and edition, which is also how its printed
 * stat block is found. One without a block isn't in the SRD, and can't be here.
 */
describe.each([
  ['2014', monsters2014, blocks2014],
  ['2024', monsters2024, blocks2024],
] as const)('the %s list', (edition, list, blocks) => {
  it('looks each monster up by name', () => {
    expect(list.filter((m) => m.link !== lookupLink(m.name, edition)).map((m) => m.name)).toEqual([]);
  });

  it("is the SRD's, each with its stat block", () => {
    const has = (m: { name: string; link: string }) => {
      const { edition: found, key } = statBlockKey(m.link, '', edition === '2014' ? '2024' : '2014');
      return found === edition && Object.hasOwn(blocks, key);
    };
    expect(list.filter((m) => !has(m)).map((m) => m.name)).toEqual([]);
    expect(list).toHaveLength(Object.keys(blocks).length);
  });
});

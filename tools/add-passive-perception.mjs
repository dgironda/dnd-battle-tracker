// Fills each monster's passive Perception ("pp") in the bestiaries,
// src/assets/2014monsters.json and 2024monsters.json. Every entry came in with
// "pp": 0, so Monster Manager showed PP 0 for all 2,512 monsters (Dec 15 UI/UX
// audit, U21). The number comes from 5e.tools' public data (its `passive`,
// the one printed in the stat block's Senses line), matched by each monster's
// own 5e.tools link as tools/add-challenge-ratings.mjs does; a monster with
// none there gets 10 + its Wisdom modifier.
//
// Run it again when the lists change:  node tools/add-passive-perception.mjs
// It changes nothing else in the files.

import { readFile, writeFile } from 'node:fs/promises';
import { LISTS, allMonsters, followCopy, linkKey } from './5etools-bestiary.mjs';

/** A monster's printed passive Perception, or null when 5e.tools gives none. */
const passiveOf = (monster, monsters) =>
  followCopy(monster, monsters, (m) => (Number.isInteger(m.passive) ? m.passive : null));

const fromWisdom = (wis) => 10 + Math.floor(((Number(wis) || 10) - 10) / 2);

const monsters = await allMonsters();
for (const path of LISTS) {
  const list = JSON.parse(await readFile(path, 'utf8'));
  const guessed = [];
  const next = list.map((entry) => {
    const printed = passiveOf(monsters.get(linkKey(entry.link)), monsters);
    if (printed === null) guessed.push(entry.name);
    return { ...entry, pp: printed ?? fromWisdom(entry.wis) };
  });
  await writeFile(path, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`${path}: ${list.length - guessed.length} of ${list.length} from 5e.tools.${guessed.length ? ` From Wisdom: ${guessed.join(', ')}` : ''}`);
}

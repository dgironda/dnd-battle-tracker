// Adds each monster's challenge rating ("cr": "1/4", "5", "30") to the
// bestiaries, src/assets/2014monsters.json and 2024monsters.json, from
// 5e.tools' public data. Each monster is matched by its own 5e.tools link (its
// name and book), the same page "View Full Stat Block" opens. A monster with
// no rating there (a spell's summoned spirit, say) is left without one.
//
// Run it again when the lists change:  node tools/add-challenge-ratings.mjs
// It changes nothing else in the files.

import { readFile, writeFile } from 'node:fs/promises';
import { LISTS, allMonsters, followCopy, linkKey } from './5etools-bestiary.mjs';

/** A monster's rating ("1/4", "5"), or null when 5e.tools gives none. */
function ratingOf(monster, monsters) {
  return followCopy(monster, monsters, (m) => {
    const cr = typeof m.cr === 'object' && m.cr !== null ? m.cr.cr : m.cr;
    return typeof cr === 'string' && /^(\d+|1\/[248])$/.test(cr) ? cr : null;
  });
}

const monsters = await allMonsters();
for (const path of LISTS) {
  const list = JSON.parse(await readFile(path, 'utf8'));
  let rated = 0;
  const missing = [];
  const next = list.map((entry) => {
    const { cr: _old, ...rest } = entry;
    const cr = ratingOf(monsters.get(linkKey(entry.link)), monsters);
    if (!cr) {
      missing.push(entry.name);
      return rest;
    }
    rated++;
    return { ...rest, cr };
  });
  await writeFile(path, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`${path}: ${rated} of ${list.length} rated.${missing.length ? ` Without one: ${missing.join(', ')}` : ''}`);
}

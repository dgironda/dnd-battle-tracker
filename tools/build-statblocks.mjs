// Builds src/assets/statblocks/{2014,2024}.json: full stat blocks for the SRD
// monsters only (SRD 5.1 for 2014, SRD 5.2 for 2024, both CC-BY-4.0, credited
// in the About panel). Keyed by the bestiary name in lower case, the same name
// the bestiary link's #fragment carries, so a renamed "Goblin 3" still finds
// "goblin". Non-SRD monsters get no block and keep their link.
//
// Source: the 5e-bits/5e-database JSON, pinned to one commit so a rebuild is
// repeatable. Run: node tools/build-statblocks.mjs [dir-with-m2014.json-and-m2024.json]
// (pass a folder to build from files you already downloaded; otherwise fetched).
import fs from 'node:fs';
import path from 'node:path';

const COMMIT = 'a6212beb4b278917c2cff41c2b04c4ef4f3e0d6f';
const src = (y) => `https://raw.githubusercontent.com/5e-bits/5e-database/${COMMIT}/src/${y}/en/5e-SRD-Monsters.json`;
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
const localDir = process.argv[2];

async function load(year) {
  if (localDir) return JSON.parse(fs.readFileSync(path.join(localDir, `m${year}.json`), 'utf8'));
  const res = await fetch(src(year));
  if (!res.ok) throw new Error(`${year}: ${res.status}`);
  return res.json();
}

const sign = (n) => (n >= 0 ? `+${n}` : `${n}`);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ABBR = { STR: 'Str', DEX: 'Dex', CON: 'Con', INT: 'Int', WIS: 'Wis', CHA: 'Cha' };

function ac(list) {
  return (list ?? [])
    .map((a) => {
      const why = a.armor?.map((x) => x.name.toLowerCase()).join(', ') || (a.type && a.type !== 'dex' ? `${a.type} armor` : a.desc);
      return why ? `${a.value} (${why})` : `${a.value}`;
    })
    .join(', ');
}

function speed(s = {}) {
  return Object.entries(s)
    .map(([k, v]) => (k === 'walk' ? v : k === 'hover' ? (v ? '(hover)' : '') : `${k} ${v}`))
    .filter(Boolean)
    .join(', ');
}

function profs(list = [], prefix) {
  return list
    .filter((p) => p.proficiency.name.startsWith(prefix))
    .map((p) => {
      const what = p.proficiency.name.slice(prefix.length);
      return `${ABBR[what] ?? what} ${sign(p.value)}`;
    })
    .join(', ');
}

function senses(s = {}) {
  return Object.entries(s)
    .map(([k, v]) => (k === 'passive_perception' ? `passive Perception ${v}` : `${k.replace(/_/g, ' ')} ${v}`))
    .join(', ');
}

/** One trait or action: name, text, and the two things the tracker counts. */
function entry(e) {
  const out = { n: e.name, d: e.desc ?? '' };
  const u = e.usage;
  if (u?.type === 'recharge on roll') out.r = u.min_value;
  if (u?.type === 'per day') out.u = u.times;
  if (u?.type === 'recharge after rest') out.rest = true;
  // 2024 spellcasting text ends at "following spells:" and keeps the list as
  // data; fold the list back into the text so the block reads like print.
  if (e.spellcasting?.spells && /:\s*$/.test(out.d)) {
    out.d += ' ' + e.spellcasting.spells.map((s) => s.name).join(', ') + '.';
  }
  return out;
}

const list = (xs) => (xs?.length ? xs.map(entry) : undefined);

function block(m) {
  const legendaryResist = m.special_abilities?.find((s) => /^Legendary Resistance/.test(s.name))?.usage?.times;
  const b = {
    size: m.size,
    type: m.subtype ? `${m.type} (${m.subtype})` : m.type,
    alignment: m.alignment,
    ac: ac(m.armor_class),
    hp: `${m.hit_points} (${m.hit_points_roll ?? m.hit_dice})`,
    speed: speed(m.speed),
    saves: profs(m.proficiencies, 'Saving Throw: ') || undefined,
    skills: profs(m.proficiencies, 'Skill: ') || undefined,
    vuln: m.damage_vulnerabilities?.length ? m.damage_vulnerabilities : undefined,
    resist: m.damage_resistances?.length ? m.damage_resistances : undefined,
    immune: m.damage_immunities?.length ? m.damage_immunities : undefined,
    condImmune: m.condition_immunities?.length ? m.condition_immunities.map((c) => c.name ?? c) : undefined,
    senses: senses(m.senses),
    languages: m.languages || '—',
    cr: m.challenge_rating,
    xp: m.xp,
    traits: list(m.special_abilities),
    actions: list(m.actions),
    bonus: list(m.bonus_actions),
    reactions: list(m.reactions),
    legendary: list(m.legendary_actions),
    legendaryResist,
  };
  for (const k of Object.keys(b)) if (b[k] === undefined) delete b[k];
  return b;
}

/** The bestiary name a SRD entry belongs under. Shapechangers come in forms;
 *  the first form listed is the one the bestiary's single entry describes. */
function bestiaryName(name, names) {
  const n = name.replace(/[’']/g, "'").toLowerCase();
  if (names.has(n)) return n;
  const base = n.replace(/,.*form$/, '').replace(/ \(.*\)$/, '').split('/')[0].trim();
  return names.has(base) ? base : null;
}

for (const year of ['2014', '2024']) {
  const srd = await load(year);
  const bestiary = JSON.parse(fs.readFileSync(path.join(root, `src/assets/${year}monsters.json`), 'utf8'));
  const names = new Set(bestiary.map((m) => m.name.replace(/[’']/g, "'").toLowerCase()));
  const out = {};
  const skipped = [];
  for (const m of srd) {
    const key = bestiaryName(m.name, names);
    if (!key) { skipped.push(m.name); continue; }
    if (out[key]) continue; // a later form of one already taken
    out[key] = block(m);
  }
  const dir = path.join(root, 'src/assets/statblocks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${year}.json`), JSON.stringify(out));
  console.log(`${year}: ${Object.keys(out).length} stat blocks${skipped.length ? `; no bestiary entry for ${skipped.join(', ')}` : ''}`);
}

/**
 * An edition's whole monster list: the ones BattleTracker comes with, and the
 * ones added to it (shelf.ts), which win a shared name. The Monster Manager
 * searches it and dmOS's Bestiary shows it.
 */
import { addedMonsters, type Edition, type MonsterRow } from './shelf';

/* The SRD's monsters, 321 for 2014 and 329 for 2024, the ones
   assets/statblocks/ has blocks for. About 190KB between the two, so each is fetched the first time it's
   wanted, and kept. */
const COMES_WITH: Record<Edition, () => Promise<{ default: unknown }>> = {
  '2014': () => import('../assets/2014monsters.json'),
  '2024': () => import('../assets/2024monsters.json'),
};

const loaded: Partial<Record<Edition, MonsterRow[]>> = {};

export async function comesWith(edition: Edition): Promise<MonsterRow[]> {
  return (loaded[edition] ??= (await COMES_WITH[edition]()).default as MonsterRow[]);
}

export async function bestiary(edition: Edition): Promise<MonsterRow[]> {
  const [ours, added] = await Promise.all([comesWith(edition), addedMonsters(edition)]);
  if (!added.length) return ours;
  const names = new Set(added.map(({ row }) => row.name.toLowerCase()));
  return [...ours.filter((m) => !names.has(m.name.toLowerCase())), ...added.map(({ row }) => row)];
}

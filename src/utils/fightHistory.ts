/**
 * The eraser: the last few states of the fight, to step back through.
 *
 * Kept in memory only (gone on reload), at most UNDO_LIMIT deep. A snapshot is
 * the whole fight as it stood (combatants, whose turn, which round), so an undo
 * puts back HP, temp HP, conditions, ticks and the turn together. Changes that
 * land close together are one step: typing "16" into a box, or ticking the
 * third box and the turn passing on its own, is undone in one go.
 */
import type { Combatant } from '../types/index';
import { byInitiative, followTurn } from './turnOrder';

const UNDO_LIMIT = 20;
/** Changes closer together than this (ms) are one step. */
export const UNDO_COALESCE_MS = 700;

export interface FightSnapshot {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
}

/** The combatants whatever order they're kept in: dmOS puts a hero's summons after them, and here it's by initiative. */
const contentOf = (combatants: readonly Combatant[]): string => JSON.stringify([...combatants].sort((x, y) => (x.id < y.id ? -1 : 1)));

/** Whether nothing has changed. The same fight back from dmOS in another order isn't a step: undone, it only came back again. */
export function sameFight(a: FightSnapshot, b: FightSnapshot): boolean {
  return (
    a.turnIndex === b.turnIndex &&
    a.round === b.round &&
    (a.combatants === b.combatants || contentOf(a.combatants) === contentOf(b.combatants))
  );
}

/** A hero's numbers that come from the Hero Manager and their sheet (useHeroEditsReachFight). */
export const HERO_STATS = ['ac', 'str', 'dex', 'con', 'int', 'wis', 'cha', 'pp', 'init'] as const;

const withoutStats = (fight: FightSnapshot): FightSnapshot => ({
  ...fight,
  combatants: fight.combatants.map((c) => (c.type === 'hero' ? { ...c, ...Object.fromEntries(HERO_STATS.map((key) => [key, 0])) } : c)),
});

/**
 * Whether all that changed is a hero's own numbers: their sheet's doing (a druid's AC back once the beast is gone),
 * not the fight's, so it isn't a step to undo. As one, it stood between the eraser and the hit that broke the form.
 */
export const onlyHeroStats = (a: FightSnapshot, b: FightSnapshot): boolean => sameFight(withoutStats(a), withoutStats(b));

/** What a hero's sheet says of their summon: dmOS puts it back whatever is done here. */
const ALLY_STATS = ['name', 'ac', 'maxHp', 'noTurn', 'str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

const statsOf = (ally: Combatant): Partial<Combatant> => Object.fromEntries(ALLY_STATS.map((key) => [key, ally[key]]));

/**
 * `fight` with the heroes' summons that are there `now`: which there are, and their numbers, is the sheets' to say
 * (`owner`: dmOS puts them in and takes them out). A summon joining isn't a step to undo: taken out, dmOS put it
 * straight back, which was a step again, without end.
 */
export function withAlliesNow(fight: FightSnapshot, now: FightSnapshot): FightSnapshot {
  const summons = new Map(now.combatants.flatMap((c) => (c.owner ? [[c.id, c] as const] : [])));
  const here = new Set(fight.combatants.map((c) => c.id));
  const combatants = fight.combatants
    .flatMap((c) => {
      if (!c.owner) return [c, ...[...summons.values()].filter((s) => s.owner === c.id && !here.has(s.id))];
      const summon = summons.get(c.id);
      return summon ? [{ ...c, ...statsOf(summon) }] : [];
    })
    .sort(byInitiative);
  const turnIndex = Math.max(0, Math.min(followTurn(fight.combatants, fight.turnIndex, combatants), combatants.length - 1));
  return { ...fight, combatants, turnIndex };
}

/** The history once `before` has been replaced; the newest step last. */
export function remember(history: readonly FightSnapshot[], before: FightSnapshot): FightSnapshot[] {
  const next = [...history, before];
  return next.length > UNDO_LIMIT ? next.slice(next.length - UNDO_LIMIT) : next;
}

/**
 * The step to go back to, for a hero whose last hit it takes back: a hit of 0 now, so dmOS tells their sheet to stop
 * asking about it (Shield, the save to keep concentrating). The older hit it had then would be no news there.
 */
export function hitsTakenBack(from: FightSnapshot, to: FightSnapshot, at = Date.now()): FightSnapshot {
  const hitAt = new Map(from.combatants.map((c) => [c.id, c.lastHit?.at ?? 0]));
  return {
    ...to,
    combatants: to.combatants.map((c) => (c.type === 'hero' && (hitAt.get(c.id) ?? 0) > (c.lastHit?.at ?? 0) ? { ...c, lastHit: { amount: 0, crit: false, at } } : c)),
  };
}

const ticksOf = (c: Combatant) => [c.action, c.bonus, c.move, c.reaction].join();

/** What changed in one combatant between `old` and `now`, the first that applies, or empty for nothing. */
function whatChanged(old: Combatant, now: Combatant): string {
  if (old.currHp !== now.currHp || old.tHp !== now.tHp) return `${old.name}'s HP back to ${old.currHp}`;
  if (old.conditions.join() !== now.conditions.join()) return `${old.name}'s conditions`;
  if (ticksOf(old) !== ticksOf(now)) return `${old.name}'s ticks`;
  if (old.initiative !== now.initiative) return `${old.name}'s initiative`;
  return JSON.stringify(old) !== JSON.stringify(now) ? old.name : '';
}

/**
 * What an undo takes back, in a few words for the battle log: "Goblin 1's HP",
 * "the turn". Empty when nothing it knows about changed.
 */
export function describeUndo(from: FightSnapshot, to: FightSnapshot): string {
  const parts: string[] = [];
  const was = new Map(to.combatants.map((c) => [c.id, c]));
  const now = new Map(from.combatants.map((c) => [c.id, c]));
  for (const c of from.combatants) {
    const old = was.get(c.id);
    if (!old) {
      parts.push(`${c.name} joining`);
      continue;
    }
    const what = whatChanged(old, c);
    if (what) parts.push(what);
  }
  for (const c of to.combatants) if (!now.has(c.id)) parts.push(`${c.name} leaving`);
  if (from.turnIndex !== to.turnIndex || from.round !== to.round) parts.push('the turn');
  if (parts.length > 3) return `${parts.slice(0, 3).join(', ')} and more`;
  return parts.join(', ');
}

/**
 * Whether a key press is Ctrl+Z (Cmd+Z on a Mac) meant for the fight: not
 * while a text field has focus, where it belongs to the field's own undo.
 * Shift+Ctrl+Z (redo) is left alone.
 */
export function isUndoKey(e: KeyboardEvent): boolean {
  if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return false;
  const t = e.target as HTMLElement | null;
  /* A ticked checkbox keeps focus, and Ctrl+Z right after ticking one should
     take the tick back, so only fields you type into are left alone. */
  const typing = t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range'].includes(t.type);
  return !(
    typing ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement ||
    t?.isContentEditable
  );
}

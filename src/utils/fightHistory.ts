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

const UNDO_LIMIT = 20;
/** Changes closer together than this (ms) are one step. */
export const UNDO_COALESCE_MS = 700;

export interface FightSnapshot {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
}

export function sameFight(a: FightSnapshot, b: FightSnapshot): boolean {
  return (
    a.turnIndex === b.turnIndex &&
    a.round === b.round &&
    (a.combatants === b.combatants || JSON.stringify(a.combatants) === JSON.stringify(b.combatants))
  );
}

/** The history once `before` has been replaced; the newest step last. */
export function remember(history: readonly FightSnapshot[], before: FightSnapshot): FightSnapshot[] {
  const next = [...history, before];
  return next.length > UNDO_LIMIT ? next.slice(next.length - UNDO_LIMIT) : next;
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
    if (old.currHp !== c.currHp || old.tHp !== c.tHp) parts.push(`${old.name}'s HP back to ${old.currHp}`);
    else if (old.conditions.join() !== c.conditions.join()) parts.push(`${old.name}'s conditions`);
    else if (old.action !== c.action || old.bonus !== c.bonus || old.move !== c.move || old.reaction !== c.reaction)
      parts.push(`${old.name}'s ticks`);
    else if (old.initiative !== c.initiative) parts.push(`${old.name}'s initiative`);
    else if (JSON.stringify(old) !== JSON.stringify(c)) parts.push(old.name);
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

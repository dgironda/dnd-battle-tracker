/**
 * The eraser's memory: the fight as it stood before each change, newest last,
 * in memory only (see utils/fightHistory.ts for the rules).
 *
 * `shown` is the state the last change left, compared by content, so dmOS
 * echoing our own change back isn't a step of its own. Starting a battle and
 * ending one aren't steps: the history is for the fight in progress, and
 * ending one forgets it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeUndo, hitsTakenBack, onlyHeroStats, remember, sameFight, UNDO_COALESCE_MS, withAlliesNow, type FightSnapshot } from '../../utils/fightHistory';

export function useFightHistory(now: FightSnapshot, restore: (step: FightSnapshot, detail: string) => void) {
  const history = useRef<FightSnapshot[]>([]);
  const shown = useRef<FightSnapshot>(now);
  const lastChangeAt = useRef(0);
  const [canUndo, setCanUndo] = useState(false);
  const { combatants, turnIndex, round } = now;

  useEffect(() => {
    const current: FightSnapshot = { combatants, turnIndex, round };
    const before = shown.current;
    if (sameFight(before, current)) return;
    shown.current = current;
    if (current.combatants.length === 0 || before.combatants.length === 0) {
      history.current = [];
      setCanUndo(false);
      return;
    }
    // Nor is a summon coming or going: its hero's sheet decides that.
    if (onlyHeroStats(withAlliesNow(before, current), current)) return;
    const at = Date.now();
    if (at - lastChangeAt.current > UNDO_COALESCE_MS || history.current.length === 0) {
      history.current = remember(history.current, before);
    }
    lastChangeAt.current = at;
    setCanUndo(true);
  }, [combatants, turnIndex, round]);

  const undo = useCallback(() => {
    let last: FightSnapshot | undefined;
    // A step that comes to nothing now is passed over: all it did was bring a summon in.
    do {
      last = history.current.at(-1);
      if (!last) return setCanUndo(false);
      history.current = history.current.slice(0, -1);
      last = withAlliesNow(last, shown.current);
    } while (sameFight(last, shown.current));
    const step = hitsTakenBack(shown.current, last);
    const detail = describeUndo(shown.current, step);
    // Marked as shown first, so the effect above doesn't take it for a new change.
    shown.current = step;
    lastChangeAt.current = 0;
    setCanUndo(history.current.length > 0);
    restore(step, detail);
  }, [restore]);

  return { canUndo, undo };
}

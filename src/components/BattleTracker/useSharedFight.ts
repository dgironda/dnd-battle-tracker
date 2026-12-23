/** Keeps this tracker and every other open one on the same fight, announcing its own changes and taking theirs. */
import { useEffect, useRef, useState } from "react";
import type { Combatant } from "../../types/index";
import type { LogEntry } from "../../utils/battleLog";
import { stampConditionRounds } from "../../utils/conditionRounds";
import { announceFight, onFightFromElsewhere } from "../../utils/fightSync";

export interface SharedFight {
  combatants: Combatant[];
  turnIndex: number;
  round: number;
  log: LogEntry[];
}

/** How long to let a change settle (ms): the third tick passes the turn a render later, and both go out together. */
const SETTLE_MS = 50;

const contentOf = ({ combatants, turnIndex, round, log }: SharedFight) =>
  JSON.stringify([combatants, turnIndex, round, log]);

/**
 * Keep this tracker and every other open one on the same fight (see
 * utils/fightSync.ts): announce what changes here, and hand what changes
 * elsewhere to `take`.
 *
 * `heard`: the fight shown came from elsewhere and is untouched, so it's saved
 * already. Saving it again here could land on top of the next change. Unless a
 * change made here hadn't been announced yet: that one was saved, maybe over
 * the fight just heard, so the heard one is saved again.
 *
 * `following`: it came from another tracker, which is the one to finish what
 * its change began. If both passed the turn on, it would pass while the other
 * still had its HP window open. dmOS has no tracker of its own to see a change
 * through, so that is left to the ones open here.
 */
export function useSharedFight(
  now: SharedFight,
  take: (fight: SharedFight) => void,
): { heard: boolean; following: boolean } {
  const { combatants, turnIndex, round, log } = now;
  const [last, setLast] = useState<(SharedFight & { from?: "tracker"; overOurs: boolean }) | null>(null);
  /** The fight as last announced or heard, by content, so hearing one isn't a change to announce. */
  const known = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** The change `timer` is waiting to announce. */
  const waiting = useRef(now);

  useEffect(
    () =>
      onFightFromElsewhere((sync) => {
        const fight: SharedFight = {
          combatants: stampConditionRounds(sync.combatants, sync.round),
          turnIndex: sync.turnIndex,
          round: sync.round,
          log: sync.log,
        };
        known.current = contentOf(fight);
        setLast({ ...fight, from: sync.from, overOurs: timer.current !== undefined });
        take(fight);
      }),
    [take],
  );

  useEffect(() => {
    const content = contentOf({ combatants, turnIndex, round, log });
    // The fight as loaded: every other tracker has it already.
    known.current ??= content;
    clearTimeout(timer.current);
    timer.current = undefined;
    if (content === known.current) return;
    waiting.current = { combatants, turnIndex, round, log };
    timer.current = setTimeout(() => {
      timer.current = undefined;
      known.current = content;
      announceFight(waiting.current);
    }, SETTLE_MS);
  }, [combatants, turnIndex, round, log]);

  /* Closed before the change had settled: say it now. */
  useEffect(() => {
    const flush = () => {
      if (timer.current === undefined) return;
      clearTimeout(timer.current);
      timer.current = undefined;
      announceFight(waiting.current);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  const shown =
    last !== null &&
    last.combatants === combatants &&
    last.turnIndex === turnIndex &&
    last.round === round &&
    last.log === log;
  return { heard: shown && !last.overOurs, following: shown && last.from === "tracker" };
}

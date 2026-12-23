/** Moving the turn along: ending it, passing it on by itself, and keeping it on the right person when somebody leaves. */
import { useCallback, useEffect, useRef } from "react";
import type { Combatant } from "../../types/index";
import { READIED_CONDITION } from "../../constants/Conditions";
import { DEVMODE } from "../../utils/devmode";
import { nextTurn, passTurn, readiedLapsing } from "../../utils/turnOrder";
import type { useCombat } from "./CombatContext";

type Combat = ReturnType<typeof useCombat>;

interface TurnFlow
  extends Pick<
    Combat,
    "combatants" | "setCombatants" | "currentTurnIndex" | "setCurrentTurnIndex" | "roundNumber" | "setRoundNumber" | "logEvent"
  > {
  /** The fight in initiative order, which is the order turns go in. */
  sortedCombatants: Combatant[];
  /** currentTurnIndex, clamped to the list. */
  safeTurnIndex: number;
  activeCombatant: Combatant | undefined;
  /** While the HP window is open the turn waits for it. */
  hpWindowOpen: boolean;
  /** While another open tracker sees its own change through, the turn waits for that (useSharedFight). */
  following: boolean;
  /** Restarts the turn timer. */
  setLastRun: (startedAt: number | null) => void;
  patchCombatant: (combatantId: string, patch: Partial<Combatant>) => void;
}

/**
 * Moving the turn along: the Next Turn step itself, the things that move it
 * without anybody pressing anything — the dead being skipped, all three boxes
 * ticked, a box unticked — and keeping it on the right person when somebody
 * leaves the fight. Returns the step and the removal, for the places that
 * take them by hand.
 */
export function useTurnFlow({
  combatants,
  setCombatants,
  currentTurnIndex,
  setCurrentTurnIndex,
  roundNumber,
  setRoundNumber,
  logEvent,
  sortedCombatants,
  safeTurnIndex,
  activeCombatant,
  hpWindowOpen,
  following,
  setLastRun,
  patchCombatant,
}: TurnFlow) {
  /* Nothing moves the turn by itself in the meantime. */
  const waiting = hpWindowOpen || following;

  const handleNextTurn = useCallback(() => {
    setLastRun(Date.now());

    /* Who goes next, and whether the round turns over: see nextTurn, which
       the dmOS bridge's endTurn shares so jFight passes turns the same way. */
    const turn = nextTurn(sortedCombatants, safeTurnIndex);
    if (!turn) {
      if (DEVMODE && sortedCombatants.length) console.warn("All combatants are dead. Battle is over.");
      return;
    }
    const { index: nextIndex, isNewRound } = turn;

    /* A readied action is held for a trigger "before the start of your next
       turn", so the chip comes off at exactly the moment the reaction refreshes
       (passTurn): on whoever's turn starts, and on an ally of theirs with no
       turn of its own. Read out here, and logged after the update, because the
       updater runs twice under StrictMode and a log entry is a side effect. */
    const startingTurn = sortedCombatants[nextIndex];
    const lapsing = readiedLapsing(sortedCombatants, startingTurn.id);

    setCombatants((prev) => passTurn(prev, startingTurn.id, isNewRound));

    /* The log says why each chip went, since nobody clicked it off. */
    for (const c of lapsing) logEvent("condition-off", c.name, { detail: READIED_CONDITION });

    setCurrentTurnIndex(nextIndex);
    if (isNewRound) setRoundNumber(roundNumber + 1);
  }, [sortedCombatants, safeTurnIndex, roundNumber, setCombatants, setCurrentTurnIndex, setRoundNumber, setLastRun, logEvent]);

  // A dead combatant has no actions to spend — mark them used so the turn can
  // move on. This used to assign straight onto the state object without a
  // setter, so React never saw the change.
  useEffect(() => {
    if (!activeCombatant) return;
    if (
      activeCombatant.conditions.includes("Dead") &&
      !(activeCombatant.action && activeCombatant.bonus && activeCombatant.move)
    ) {
      patchCombatant(activeCombatant.id, { action: true, bonus: true, move: true });
    }
  }, [activeCombatant, patchCombatant]);

  // Advance turn when action, bonus, and move are all checked. Not for an
  // ally's ticks: it never holds a turn to end (see below).
  //
  // The dead too: dying on your own turn ticks all three (above), and the turn
  // has to move on from there. Leaving them out here is what left the turn
  // stuck on a monster killed on its own turn, boxes ticked, nobody next.
  useEffect(() => {
    if (!activeCombatant || waiting) return;
    if (activeCombatant.noTurn) return;

    if (activeCombatant.action && activeCombatant.bonus && activeCombatant.move) {
      handleNextTurn();
    }
  }, [activeCombatant, waiting, handleNextTurn]);

  /* An ally that acts on its hero's turn (noTurn) never holds one. When the
     turn lands on one anyway (it sorts first as the fight starts, or whoever
     was acting is taken out and it slides into their place), pass it straight
     on, by the rule Next Turn uses: nextTurn skips allies. Unless nobody is
     left who can take it, when passing would only restart the timer. The
     condition reminder and the death-save window skip allies too, so neither
     comes up for the moment the turn rests on one. */
  useEffect(() => {
    if (!activeCombatant?.noTurn || waiting) return;
    if (nextTurn(sortedCombatants, safeTurnIndex)) handleNextTurn();
  }, [activeCombatant, waiting, sortedCombatants, safeTurnIndex, handleNextTurn]);

  /* Unchecking a box hands the turn back to that combatant, when they come
     before whoever is acting: the DM taking a turn back to put it right.

     Only a box going from ticked to clear counts. This used to hand the turn
     to the first combatant with ANY box clear, on every change to the fight,
     so somebody arriving above the active combatant with their boxes still
     clear (a newcomer, or a corrected total) took the turn mid-way through
     someone else's. They wait for it to end now; see handleNextTurn.

     Never to an ally with no turn of its own (noTurn): its boxes record what
     it spent on its hero's turn, and putting one right isn't taking a turn. */
  const lastSeen = useRef<Combatant[] | null>(null);
  useEffect(() => {
    const before = lastSeen.current;
    lastSeen.current = combatants;
    if (!before || sortedCombatants.length === 0) return;

    const was = new Map(before.map((c) => [c.id, c]));
    const takenBack = sortedCombatants.findIndex((c) => {
      const old = was.get(c.id);
      return (
        old !== undefined &&
        !c.conditions.includes("Dead") &&
        !c.noTurn &&
        ((old.action && !c.action) || (old.bonus && !c.bonus) || (old.move && !c.move))
      );
    });

    if (takenBack !== -1 && takenBack < safeTurnIndex) {
      if (DEVMODE) console.log("Switching turn because of an uncheck");
      setCurrentTurnIndex(takenBack);
    }
    // Deliberately keyed on combatants only: this reacts to edits, not to the
    // turn pointer moving.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combatants]);

  // Keep the clamped index in sync if the list shrank underneath us.
  useEffect(() => {
    if (sortedCombatants.length > 0 && currentTurnIndex !== safeTurnIndex) {
      setCurrentTurnIndex(safeTurnIndex);
    }
  }, [currentTurnIndex, safeTurnIndex, sortedCombatants.length, setCurrentTurnIndex]);

  /**
   * Take someone out of the running battle.
   *
   * The turn has to survive it: the index points into the initiative-sorted
   * list, so removing anyone above the current combatant would otherwise hand
   * the turn to the wrong person. Whoever is up stays up, tracked by id rather
   * than by position, and if it is THEM being removed the turn passes to
   * whoever slides into their slot.
   */
  const removeFromBattle = useCallback(
    (id: string) => {
      const activeId = sortedCombatants[safeTurnIndex]?.id;
      const leaving = combatants.find((c) => c.id === id);
      const remaining = combatants.filter((c) => c.id !== id);
      if (leaving) logEvent("left", leaving.name);
      setCombatants(remaining);

      if (remaining.length === 0) {
        setCurrentTurnIndex(0);
        return;
      }

      const nextSorted = [...remaining].sort((a, b) => b.initiative - a.initiative);
      if (id === activeId) {
        setCurrentTurnIndex(Math.min(safeTurnIndex, nextSorted.length - 1));
        return;
      }
      const stillAt = nextSorted.findIndex((c) => c.id === activeId);
      setCurrentTurnIndex(
        stillAt >= 0 ? stillAt : Math.min(safeTurnIndex, nextSorted.length - 1)
      );
    },
    [combatants, sortedCombatants, safeTurnIndex, setCombatants, setCurrentTurnIndex, logEvent]
  );

  return { handleNextTurn, removeFromBattle };
}

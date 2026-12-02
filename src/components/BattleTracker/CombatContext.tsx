import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { InitiativeDialog } from './InitiativeDialog';
import { InitiativeTable, type InitiativeEntry } from './InitiativeTable';
import { Hero, Monster, Combatant } from "../../types/index";
import {
  getCombatants,
  getRoundNumber,
  getTurnIndex,
  storeCombatants,
  storeTurnIndex,
  getBattleLog,
  storeBattleLog,
  STORAGE_KEYS,
  type BattleSync,
} from '../../utils/LocalStorage';
import { appendEntry, makeEntry, type LogEntry, type LogKind } from '../../utils/battleLog';
import { stampConditionRounds } from '../../utils/conditionRounds';
import { monsterCombatant } from '../../utils/newCombatant';
import { byInitiative, followTurn } from '../../utils/turnOrder';
import { useMonsters } from "../../hooks/useMonsters";
import type { FightSnapshot } from '../../utils/fightHistory';
import { useFightHistory } from './useFightHistory';

interface CombatContextType {
  combatants: Combatant[];
  setCombatants: React.Dispatch<React.SetStateAction<Combatant[]>>;
  currentTurnIndex: number;
  setCurrentTurnIndex: (i: number) => void;
  roundNumber: number;
  setRoundNumber: (r: number) => void;
  addMonsterToCombat: (monster: Monster) => Promise<void>;
  addHeroToCombat: (hero: Hero) => Promise<void>;
  currentCombatant: Hero | Monster | null;
  /** Prompt for one combatant's initiative. Rejects if the user cancels. */
  askForInitiative: (entity: Hero | Monster) => Promise<number>;
  /**
   * Ask for everyone's initiative at once, in one table (manual mode).
   * Resolves with each entry's initiative by id; rejects if the user cancels.
   */
  askForInitiatives: (groups: InitiativeEntry[][]) => Promise<Record<string, number>>;
  /** Abort a pending initiative prompt, rejecting whoever is awaiting it. */
  cancelInitiative: () => void;

  /** What has happened this battle, oldest first. */
  battleLog: LogEntry[];
  /**
   * Record something. Called at the point the thing happens rather than
   * inferred from a state diff — see utils/battleLog.ts for why.
   */
  logEvent: (
    kind: LogKind,
    who: string,
    extra?: Partial<Pick<LogEntry, "amount" | "from" | "to" | "detail">>,
  ) => void;
  /**
   * Wipe the log. Called when the battle is cleared — the record belongs to
   * the fight, and leaving it would put the last battle's history behind the
   * next battle's button.
   */
  clearBattleLog: () => void;
  /** Whether the eraser has anything to take back. */
  canUndo: boolean;
  /** Put the fight back one step (see utils/fightHistory.ts). */
  undo: () => void;
}

const CombatContext = createContext<CombatContextType | null>(null);

/** Thrown into the start-battle loop when the user cancels an initiative roll. */
const INITIATIVE_CANCELLED = "INITIATIVE_CANCELLED";

export function CombatProvider({ children }: { children: React.ReactNode }) {
  const { setMonsters } = useMonsters();

  /* Stamped on the way in as well as on every write: the initialiser does not
     go through the wrapper below, so a reload would otherwise leave the
     conditions already on the table with no start round until something else
     happened to touch the roster — and they would then be dated to whatever
     round that was. */
  const [combatants, setCombatantsRaw] = useState<Combatant[]>(() =>
    stampConditionRounds(getCombatants() || [], getRoundNumber()),
  );
  const [currentTurnIndex, setCurrentTurnIndex] = useState(() => getTurnIndex());
  const [roundNumber, setRoundNumber] = useState(() => getRoundNumber());
  const [currentCombatant, setCurrentCombatant] = useState<Hero | Monster | null>(null);
  const [initiativeResolver, setInitiativeResolver] = useState<((init: number) => void) | null>(null);
  /* The table's equivalent of the two above: who is in it, and who to answer. */
  const [tablePrompt, setTablePrompt] = useState<{
    groups: InitiativeEntry[][];
    resolve: (initiatives: Record<string, number>) => void;
  } | null>(null);
  const [battleLog, setBattleLog] = useState<LogEntry[]>(() => getBattleLog());

  /* The round is read through a ref rather than taken as a dependency: every
     log call would otherwise rebuild `logEvent`, and every consumer of the
     context with it, on each turn. */
  const roundRef = useRef(0);

  // Rejecter paired with the current prompt, so cancelling unwinds the await
  // chain in useBattleManager instead of leaving it hanging forever.
  const initiativeRejecter = useRef<((reason: unknown) => void) | null>(null);

  /* Kept current every render, so logEvent can stamp the round without taking
     it as a dependency. */
  roundRef.current = roundNumber;

  /* The fight and the turn as they stand, for joining below. A join finishes
     after the initiative prompt has been answered, by which point the values
     it closed over can be a render old. */
  const combatantsRef = useRef(combatants);
  combatantsRef.current = combatants;
  const turnIndexRef = useRef(currentTurnIndex);
  turnIndexRef.current = currentTurnIndex;

  /* Every write to the roster goes through here, so a condition is stamped
     with the round it began in whichever path applied it — the picker, a hero
     joining mid-fight, damage dropping somebody into death saves, or a saved
     battle being loaded. Stamping at each of those call sites instead would
     hold until the next one was written and nobody remembered this.

     The round comes from the ref, so this keeps one identity for the life of
     the provider: it is handed to every consumer, and rebuilding it each round
     would rerender all of them. */
  const setCombatants = useCallback<React.Dispatch<React.SetStateAction<Combatant[]>>>(
    (update) =>
      setCombatantsRaw((prev) =>
        stampConditionRounds(
          typeof update === "function"
            ? (update as (previous: Combatant[]) => Combatant[])(prev)
            : update,
          roundRef.current,
        ),
      ),
    [],
  );

  const logEvent = useCallback<CombatContextType["logEvent"]>((kind, who, extra) => {
    setBattleLog((prev) => appendEntry(prev, makeEntry(kind, who, roundRef.current, extra)));
  }, []);

  const clearBattleLog = useCallback(() => setBattleLog([]), []);

  useEffect(() => {
    storeBattleLog(battleLog);
  }, [battleLog]);

  /* A heading whenever the round turns over.
     `lastLoggedRound` starts at whatever was restored, so reloading mid-fight
     does not stamp the round you are already in a second time. Round 0 is the
     no-battle state and is never a heading. */
  const lastLoggedRound = useRef<number | null>(null);
  useEffect(() => {
    if (lastLoggedRound.current === null) {
      lastLoggedRound.current = roundNumber;
      return;
    }
    if (roundNumber > lastLoggedRound.current && roundNumber > 0) {
      logEvent("round", "");
    }
    lastLoggedRound.current = roundNumber;
  }, [roundNumber, logEvent]);

  /* The fight can change from outside this page: dmOS's jFight applies damage
     through the bridge, which writes storage directly. Pick that up, the way
     the roster picks up hero edits. Writing it back afterwards changes
     nothing, so this can't loop. */
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      /* From the bridge's snapshot only, never its separate keys: they can
         arrive apart, and a tracker that saw the new turn with the old boxes
         would act on it, or save the old boxes back. See BattleSync. The
         bridge logs any new round itself, so the heading isn't added again. */
      if (e.key !== STORAGE_KEYS.battleSync || !e.newValue) return;
      let sync: BattleSync;
      try {
        sync = JSON.parse(e.newValue) as BattleSync;
      } catch {
        return;
      }
      lastLoggedRound.current = sync.round;
      setRoundNumber(sync.round);
      setCurrentTurnIndex(sync.turnIndex);
      setCombatants(sync.combatants);
      setBattleLog(sync.log);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [setCombatants]);

  /* The eraser (see useFightHistory). An undo is an ordinary change to the
     fight: saved, and synced to dmOS, like any other. */
  const { canUndo, undo } = useFightHistory(
    { combatants, turnIndex: currentTurnIndex, round: roundNumber },
    useCallback(
      (step: FightSnapshot, detail: string) => {
        lastLoggedRound.current = step.round;
        setCombatants(step.combatants);
        setCurrentTurnIndex(step.turnIndex);
        setRoundNumber(step.round);
        logEvent("undone", "", detail ? { detail } : undefined);
      },
      [setCombatants, logEvent],
    ),
  );

  // Persist on change.
  //
  // The `combatants.length === 0` guard that used to sit here was described in
  // this comment as already removed, but was still in the code — so ending a
  // battle wrote nothing, and the old one came back on the next load. Clearing
  // a battle looked like it worked right up until you refreshed.
  //
  // Nothing needs the guard: `combatants` is seeded FROM storage, so the first
  // run after mount writes back exactly what it read either way.
  useEffect(() => {
    storeTurnIndex(currentTurnIndex);
    storeCombatants(combatants, roundNumber);
  }, [combatants, currentTurnIndex, roundNumber]);

  const cancelInitiative = useCallback(() => {
    const reject = initiativeRejecter.current;
    initiativeRejecter.current = null;
    setInitiativeResolver(null);
    setCurrentCombatant(null);
    setTablePrompt(null);
    reject?.(INITIATIVE_CANCELLED);
  }, []);

  const askForInitiative = useCallback((entity: Hero | Monster): Promise<number> => {
    return new Promise<number>((resolve, reject) => {
      initiativeRejecter.current = reject;
      setCurrentCombatant(entity);
      setInitiativeResolver(() => resolve);
    });
  }, []);

  const askForInitiatives = useCallback(
    (groups: InitiativeEntry[][]): Promise<Record<string, number>> =>
      new Promise<Record<string, number>>((resolve, reject) => {
        initiativeRejecter.current = reject;
        setTablePrompt({ groups, resolve });
      }),
    [],
  );

  /**
   * Put someone into the running fight without taking the turn off whoever
   * is acting.
   *
   * The turn is a position in initiative order, so a newcomer sorted in above
   * the active combatant used to push the turn onto the wrong person. Now the
   * turn stays put; a newcomer whose place in this round has already gone by
   * takes their turn as soon as the one in progress ends (see useTurnFlow).
   * Returns false, and changes nothing, if they are already in it.
   */
  const joinFight = useCallback((newcomer: Combatant) => {
    const before = combatantsRef.current;
    if (before.some((c) => c.id === newcomer.id)) return false;
    const after = [...before, newcomer].sort(byInitiative);
    setCombatants(after);
    setCurrentTurnIndex(followTurn(before, turnIndexRef.current, after));
    return true;
  }, [setCombatants]);

  /**
   * Adds a monster into an *existing combat*, with initiative dialog
   */
  const addMonsterToCombat = useCallback(async (monster: Monster) => {
    if (!monster) return;

    let initiative: number;
    try {
      initiative = await askForInitiative(monster);
    } catch {
      return; // cancelled - leave the monster in the manager
    }

    const newCombatant = monsterCombatant(monster, initiative);

    if (joinFight(newCombatant)) logEvent("joined", newCombatant.name);

    // Remove from the selection pool through the shared roster so the manager
    // updates too. This used to write localStorage directly, leaving every
    // mounted copy of the monster list stale.
    setMonsters((prev) => prev.filter((m) => m.id !== monster.id));
  }, [askForInitiative, setMonsters, logEvent, joinFight]);

  /**
   * Adds a hero into an *existing combat*, with the initiative dialog.
   *
   * Unlike a monster, a hero is NOT taken off the roster afterwards: the party
   * is a standing list that outlives any one fight, where a monster in the
   * manager is stock waiting to be spent. The guard below is what replaces
   * that removal — a hero already in the fight cannot join it twice.
   */
  const addHeroToCombat = useCallback(async (hero: Hero) => {
    if (!hero) return;
    if (combatants.some((c) => c.id === hero.id)) return;

    let initiative: number;
    try {
      initiative = await askForInitiative(hero);
    } catch {
      return; // cancelled
    }

    const newCombatant: Combatant = {
      id: hero.id,
      name: hero.name,
      link: hero.link,
      type: 'hero',
      currHp: hero.currHp ?? hero.hp,
      maxHp: hero.maxHp ?? hero.hp,
      tHp: hero.tHp ?? 0,
      initiative,
      action: false,
      bonus: false,
      move: false,
      reaction: false,
      conditions: hero.conditions ?? [],
      init: hero.init,
      deathsaves: [],
      ac: hero.ac,
      str: hero.str,
      dex: hero.dex,
      con: hero.con,
      int: hero.int,
      wis: hero.wis,
      cha: hero.cha,
      pp: hero.pp,
    };

    if (joinFight(newCombatant)) logEvent("joined", newCombatant.name);
  }, [askForInitiative, combatants, logEvent, joinFight]);

  const value = useMemo(
    () => ({
      combatants,
      setCombatants,
      currentTurnIndex,
      setCurrentTurnIndex,
      roundNumber,
      setRoundNumber,
      addMonsterToCombat,
      addHeroToCombat,
      currentCombatant,
      askForInitiative,
      askForInitiatives,
      cancelInitiative,
      battleLog,
      logEvent,
      clearBattleLog,
      canUndo,
      undo,
    }),
    [
      canUndo,
      undo,
      combatants,
      setCombatants,
      currentTurnIndex,
      roundNumber,
      battleLog,
      logEvent,
      clearBattleLog,
      addMonsterToCombat,
      addHeroToCombat,
      currentCombatant,
      askForInitiative,
      askForInitiatives,
      cancelInitiative,
    ]
  );

  return (
    <CombatContext.Provider value={value}>
      {children}

      {/*
        The single initiative prompt for the whole app. BattleTracker used to
        render a second one off its own local state, so two dialogs existed for
        the same job.
      */}
      {initiativeResolver && currentCombatant && (
        <InitiativeDialog
          combatantName={currentCombatant.name}
          initiativeModifier={currentCombatant.init || 0}
          onSubmit={(initiative: number) => {
            initiativeRejecter.current = null;
            const resolve = initiativeResolver;
            setInitiativeResolver(null);
            setCurrentCombatant(null);
            resolve(initiative);
          }}
          onCancel={cancelInitiative}
        />
      )}

      {/* Manual mode's table: everyone at once, in any order. */}
      {tablePrompt && (
        <InitiativeTable
          groups={tablePrompt.groups}
          onSubmit={(initiatives) => {
            initiativeRejecter.current = null;
            const { resolve } = tablePrompt;
            setTablePrompt(null);
            resolve(initiatives);
          }}
          onCancel={cancelInitiative}
        />
      )}
    </CombatContext.Provider>
  );
}

export function useCombat() {
  const context = useContext(CombatContext);
  if (!context) throw new Error('useCombat must be used inside CombatProvider');
  return context;
}

/**
 * Keeping every open BattleTracker on the same fight.
 *
 * Each open tracker holds the fight in memory and saves all of it on every
 * change. One that didn't hear about another's change went on showing the old
 * fight, and its next save put the old fight back over the new one, turn and
 * all. So whoever changes the fight announces the whole of it in one value
 * (BattleSync), and every other tracker takes it from there: the latest edit
 * wins. dmOS's bridge announces its changes the same way.
 */
import {
  currentCampaignId,
  STORAGE_KEYS,
  storeBattleLog,
  storeCampaignBattleSync,
  storeCombatants,
  storeTurnIndex,
  type BattleSync,
} from "./LocalStorage";

type Listener = (sync: BattleSync) => void;
const listeners = new Set<Listener>();

/** When the newest announcement this page has made or heard was written. */
let lastAt = 0;

function parse(raw: string | null): BattleSync | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BattleSync;
  } catch {
    return null; // A snapshot that won't parse changes nothing.
  }
}

function readStored(): BattleSync | null {
  try {
    return parse(localStorage.getItem(STORAGE_KEYS.battleSync));
  } catch {
    return null; // Blocked storage: nothing to follow.
  }
}

/**
 * Two trackers changed at the same moment pass each other's news: taking both
 * would swap their fights over. So the one that spoke last keeps its own. Only
 * for a moment, so a computer's clock set back doesn't stop them listening.
 */
const crossed = (sync: BattleSync): boolean => sync.at < lastAt && lastAt - sync.at < 1000;

function hear(sync: BattleSync): void {
  lastAt = sync.at;
  for (const listener of listeners) listener(sync);
}

function onStorage(e: StorageEvent): void {
  /* From the snapshot only, never the fight's separate keys: they can arrive
     apart, and a tracker that saw the new turn with the old boxes would act on
     it, or save the old boxes back. */
  if (e.key !== STORAGE_KEYS.battleSync) return;
  const sync = parse(e.newValue);
  if (sync && !crossed(sync)) hear(sync);
}

/** A tab the browser had put to sleep isn't told what it missed, so it looks when it comes back. */
function catchUp(): void {
  if (document.visibilityState === "hidden") return;
  const sync = readStored();
  if (sync && sync.at > lastAt) hear(sync);
}

/** Call `listener` with the fight whenever another tracker, or dmOS, changes it. */
export function onFightFromElsewhere(listener: Listener): () => void {
  if (listeners.size === 0) {
    lastAt = readStored()?.at ?? 0;
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", catchUp);
    document.addEventListener("visibilitychange", catchUp);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", catchUp);
    document.removeEventListener("visibilitychange", catchUp);
  };
}

type Fight = Pick<BattleSync, "combatants" | "turnIndex" | "round" | "log">;

/** Save the whole fight, as it's shown here. */
export function saveFight({ combatants, turnIndex, round, log }: Fight): void {
  storeTurnIndex(turnIndex);
  storeCombatants(combatants, round);
  storeBattleLog(log);
}

/**
 * Announce this tracker's fight. It's saved again first: another tracker may
 * have saved its own since, and the one announced must be the one shown here.
 */
export function announceFight(fight: Fight): void {
  try {
    saveFight(fight);
    storeCampaignBattleSync(currentCampaignId(), "tracker");
    lastAt = readStored()?.at ?? lastAt;
  } catch (error) {
    // Full storage. The fight itself is saved; the others see it when they reload.
    console.error("Couldn't tell the other open trackers about this change:", error);
  }
}

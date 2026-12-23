import { Hero, Monster, Combatant, Attack } from '../types/index';
import type { LogEntry } from "./battleLog";

/**
 * Single source of truth for every localStorage key the app uses.
 *
 * These used to be re-declared in Utils.tsx, monsterShareURL.tsx and twice in
 * BattleManager.tsx. One of those copies spelled the round key "roundnumber"
 * while the reader used "roundNumber", so imported battles silently lost their
 * round. Import these constants instead of typing the strings again.
 *
 * Most of them belong to a campaign (see below), so they are getters: each one
 * names the active campaign's copy. The settings, saved monster attacks and
 * typed-in conditions are shared by every campaign.
 */
export const STORAGE_KEYS = {
  get heroes() { return activeKey("storedHeroes"); },
  /** The Monster Manager's library: each campaign has its own, so monsters
      prepped for one game don't turn up in another. Monsters from before this
      sit under the old key, which is the default campaign's. */
  get monsters() { return activeKey("storedMonsters"); },
  get combatants() { return activeKey("storedCombatants"); },
  get round() { return activeKey("roundNumber"); },
  get turnIndex() { return activeKey("currentTurnIndex"); },
  get turnStart() { return activeKey("turnStartedAt"); },
  settings: "appSettings",
  get savedBattles() { return activeKey("savedBattles"); },
  get battleLog() { return activeKey("battleLog"); },
  /** The whole fight in one value, announced to every open tracker: see BattleSync. */
  get battleSync() { return activeKey("battleSync"); },
  /** Names of the conditions people typed in — see utils/customConditions.ts.
      Shared by every campaign, like the monster library. */
  customConditions: "customConditions",
  /** The campaign's own conditions, from dmOS's Rules Manager: see utils/conditionRules.ts. */
  get conditionRules() { return activeKey("conditionRules"); },
  /** The campaign's Battle Link room: its public code, and the DM's key to it.
      See utils/playerRoom.ts. */
  get playerRoomCode() { return activeKey("playerRoomCode"); },
  get playerRoomKey() { return activeKey("playerRoomKey"); },
};

/* --------------------------------------------------------------- campaigns */

/**
 * A DM running several games keeps each one's party and fights apart. dmOS
 * picks the campaign (through the bridge, src/bridge.ts) and BattleTracker
 * follows it. The list of campaigns lives in dmOS; all BattleTracker keeps is
 * which one is active, and each campaign's data.
 *
 * The default campaign's data sits under the original, unprefixed keys, so
 * everything saved before campaigns existed is simply the default campaign,
 * and somebody who never opens dmOS never sees a difference.
 */
export interface CampaignRef {
  id: string;
  name: string;
}

export const DEFAULT_CAMPAIGN_ID = "default";
export const ACTIVE_CAMPAIGN_KEY = "activeCampaign";
const CAMPAIGN_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** The keys each campaign keeps its own copy of, by their unprefixed names. */
const CAMPAIGN_SCOPED = [
  "storedHeroes",
  "storedMonsters",
  "storedCombatants",
  "roundNumber",
  "currentTurnIndex",
  "turnStartedAt",
  "savedBattles",
  "battleLog",
  "battleSync",
  "conditionRules",
  "playerRoomCode",
  "playerRoomKey",
  /* Last: clearing the keys above stamps it, so it has to go after them. */
  "changeStamps",
];

export function isCampaignId(id: unknown): id is string {
  return typeof id === "string" && CAMPAIGN_ID.test(id);
}

/** Where `campaignId` keeps `baseKey`. */
export function campaignKey(baseKey: string, campaignId: string): string {
  return campaignId === DEFAULT_CAMPAIGN_ID ? baseKey : `campaign:${campaignId}:${baseKey}`;
}

/** The campaign dmOS last chose, or null if it never has. */
export function readActiveCampaign(): CampaignRef | null {
  const stored = readJSON<Partial<CampaignRef> | null>(ACTIVE_CAMPAIGN_KEY, null);
  if (!stored || !isCampaignId(stored.id)) return null;
  return { id: stored.id, name: typeof stored.name === "string" ? stored.name : stored.id };
}

export function storeActiveCampaign(campaign: CampaignRef): void {
  writeKey(ACTIVE_CAMPAIGN_KEY, JSON.stringify(campaign));
  /* Remembered by name, so "Copy to campaign…" can say which is which. */
  const names = readJSON<Record<string, string>>(CAMPAIGN_NAMES_KEY, {});
  if (names[campaign.id] !== campaign.name) {
    writeKey(CAMPAIGN_NAMES_KEY, JSON.stringify({ ...names, [campaign.id]: campaign.name }));
  }
}

const CAMPAIGN_NAMES_KEY = "campaignNames";
/** What the default campaign is called: it is BattleTracker on its own, outside any dmOS campaign. */
const DEFAULT_CAMPAIGN_NAME = "BattleTracker on its own";

/**
 * Every campaign this browser has data for, the default first: the ones dmOS
 * has filled in here, named as dmOS last named them (or by id, for one never
 * opened in this browser).
 */
export function knownCampaigns(): CampaignRef[] {
  const names = readJSON<Record<string, string>>(CAMPAIGN_NAMES_KEY, {});
  const ids = new Set<string>();
  try {
    for (const key of Object.keys(localStorage)) {
      const id = key.match(/^campaign:([a-z0-9-]+):/)?.[1];
      if (id && isCampaignId(id)) ids.add(id);
    }
  } catch {
    /* Blocked storage: only the default. */
  }
  const active = readActiveCampaign();
  if (active && active.id !== DEFAULT_CAMPAIGN_ID) ids.add(active.id);
  ids.delete(DEFAULT_CAMPAIGN_ID);
  return [
    { id: DEFAULT_CAMPAIGN_ID, name: DEFAULT_CAMPAIGN_NAME },
    ...[...ids].map((id) => ({ id, name: names[id] ?? id })).sort((a, b) => a.name.localeCompare(b.name)),
  ];
}

/** The campaign this page is working in. */
export function currentCampaignId(): string {
  pinnedCampaignId ??= readActiveCampaign()?.id ?? DEFAULT_CAMPAIGN_ID;
  return pinnedCampaignId;
}

/**
 * The campaign this page works in, fixed when it is first asked for.
 *
 * Fixed on purpose. The app holds the roster and the fight in memory and
 * writes them back as they change; if the keys moved under it mid-session it
 * would write one campaign's party into another's. A switch reloads the page
 * instead (see reloadOnCampaignSwitch).
 */
let pinnedCampaignId: string | null = null;

function activeKey(baseKey: string): string {
  pinnedCampaignId ??= readActiveCampaign()?.id ?? DEFAULT_CAMPAIGN_ID;
  return campaignKey(baseKey, pinnedCampaignId);
}

/** Reload the page when dmOS (in another frame or tab) switches campaign. */
/**
 * True once dmOS has moved this page's campaign on, until the page reloads.
 *
 * Nothing should be written then: the page still holds the old campaign's
 * fight, and when dmOS deletes a campaign, writing it back would bring the
 * deleted campaign's keys straight back.
 */
function campaignMovedOn(): boolean {
  return pinnedCampaignId !== null && (readActiveCampaign()?.id ?? DEFAULT_CAMPAIGN_ID) !== pinnedCampaignId;
}

export function reloadOnCampaignSwitch(): void {
  window.addEventListener("storage", (e) => {
    if (e.key !== ACTIVE_CAMPAIGN_KEY || pinnedCampaignId === null) return;
    const next = readActiveCampaign()?.id ?? DEFAULT_CAMPAIGN_ID;
    if (next !== pinnedCampaignId) window.location.reload();
  });
}

/** Forget the pinned campaign so the next key read looks again. For tests. */
export function unpinCampaign(): void {
  pinnedCampaignId = null;
}

/** Delete everything a campaign kept. The default campaign can't be deleted. */
export function clearCampaign(campaignId: string): void {
  if (campaignId === DEFAULT_CAMPAIGN_ID) return;
  for (const key of CAMPAIGN_SCOPED) removeKey(campaignKey(key, campaignId));
}

/**
 * The photo ids that saved battles in every *other* campaign point at.
 *
 * Photos live in one IndexedDB store for all campaigns, and the Battle Manager
 * sweeps out any photo its battles don't use. It only sees the active
 * campaign's battles, so without these it would delete every other
 * campaign's photos.
 */
export function otherCampaignPhotoIds(): string[] {
  const active = STORAGE_KEYS.savedBattles;
  const ids: string[] = [];
  let keys: string[] = [];
  try {
    keys = Object.keys(localStorage);
  } catch {
    return ids;
  }
  for (const key of keys) {
    if (key === active || !/^(campaign:[a-z0-9-]+:)?savedBattles$/.test(key)) continue;
    const battles = readJSON<unknown>(key, []);
    if (!Array.isArray(battles)) continue;
    for (const battle of battles) {
      if (typeof battle?.photoId === "string") ids.push(battle.photoId);
    }
  }
  return ids;
}

/** Any campaign's heroes, not just the active one's: the bridge edits them. */
export function getCampaignHeroes(campaignId: string): Hero[] {
  return readJSON<Hero[]>(campaignKey("storedHeroes", campaignId), []);
}

export function storeCampaignHeroes(campaignId: string, heroes: Hero[]): void {
  writeKey(campaignKey("storedHeroes", campaignId), JSON.stringify(heroes));
}

/** Any campaign's monster library, for the bridge and "Copy to campaign…". */
export function getCampaignMonsters(campaignId: string): Monster[] {
  return readJSON<Monster[]>(campaignKey("storedMonsters", campaignId), []);
}

export function storeCampaignMonsters(campaignId: string, monsters: Monster[]): void {
  writeKey(campaignKey("storedMonsters", campaignId), JSON.stringify(monsters));
}

/** Any campaign's fight in progress, for the bridge (dmOS's jFight acts on it). */
export function getCampaignBattle(campaignId: string): { combatants: Combatant[]; round: number; turnIndex: number } {
  return {
    combatants: readJSON<Combatant[]>(campaignKey("storedCombatants", campaignId), []),
    round: readInt(campaignKey("roundNumber", campaignId), 0),
    turnIndex: Math.max(0, readInt(campaignKey("currentTurnIndex", campaignId), 0)),
  };
}

export function storeCampaignCombatants(campaignId: string, combatants: Combatant[]): void {
  writeKey(campaignKey("storedCombatants", campaignId), JSON.stringify(combatants));
}

/**
 * The fight as the dmOS bridge or an open tracker just left it, in one value.
 *
 * Each writes the fight's keys one by one, and another tab hears about them
 * one by one too, over a channel that can deliver them some time apart. A
 * tracker that reloaded on the first of them could read the new turn with the
 * old combatants, and then save those back over the newer fight. So whoever
 * changed it also writes this, last, and an open tracker takes the fight from
 * it alone (utils/fightSync.ts): one value, so it always arrives whole.
 */
export interface BattleSync {
  combatants: Combatant[];
  round: number;
  turnIndex: number;
  turnStartedAt: number | null;
  log: LogEntry[];
  /** When it was written, so writing the same fight twice still announces it. */
  at: number;
  /** Who changed it. The bridge leaves this out. */
  from?: "tracker";
}

export function storeCampaignBattleSync(campaignId: string, from?: BattleSync["from"]): void {
  const battle = getCampaignBattle(campaignId);
  const startedAt = readInt(campaignKey("turnStartedAt", campaignId), 0);
  const sync: BattleSync = {
    ...battle,
    turnStartedAt: startedAt > 0 ? startedAt : null,
    log: getCampaignBattleLog(campaignId),
    at: Date.now(),
    from,
  };
  writeKey(campaignKey("battleSync", campaignId), JSON.stringify(sync));
}

/** A whole turn change for any campaign: whose turn, the round, when it began, and the fight. */
export function storeCampaignTurn(
  campaignId: string,
  turn: { combatants: Combatant[]; round: number; turnIndex: number; startedAt: number },
): void {
  writeKey(campaignKey("currentTurnIndex", campaignId), String(turn.turnIndex));
  writeKey(campaignKey("roundNumber", campaignId), String(turn.round));
  writeKey(campaignKey("turnStartedAt", campaignId), String(turn.startedAt));
  writeKey(campaignKey("storedCombatants", campaignId), JSON.stringify(turn.combatants));
}

export function getCampaignBattleLog(campaignId: string): LogEntry[] {
  return readJSON<LogEntry[]>(campaignKey("battleLog", campaignId), []);
}

export function storeCampaignBattleLog(campaignId: string, log: LogEntry[]): void {
  writeKey(campaignKey("battleLog", campaignId), JSON.stringify(log));
}

/* -------------------------------------------------------- monster attacks */

/**
 * Saved attacks for each kind of monster, edited in dmOS's Bestiary.
 *
 * Kept by kind ("Goblin"), not by monster: the roster holds one entry per
 * goblin, and every goblin should swing the same scimitar. Shared by every
 * campaign, like the monster library.
 */
export const MONSTER_ATTACKS_KEY = "monsterAttacks";

/** "Goblin 3" and "goblin" are both the kind "goblin". */
export function monsterKind(name: string): string {
  return name.replace(/\s+\d+$/, "").trim().toLowerCase();
}

export function getMonsterAttacks(): Record<string, Attack[]> {
  const stored = readJSON<Record<string, Attack[]>>(MONSTER_ATTACKS_KEY, {});
  return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
}

export function storeMonsterAttacks(attacks: Record<string, Attack[]>): void {
  writeKey(MONSTER_ATTACKS_KEY, JSON.stringify(attacks));
}

/** Raised when a write fails because the origin's storage quota is full. */
export class StorageQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageQuotaError";
  }
}

function isQuotaError(error: unknown): boolean {
  if (!(error instanceof DOMException)) return false;
  return (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22
  );
}

/* ----------------------------------------------------------- change stamps */

/**
 * When each part of a campaign last changed here: its party (the heroes), its
 * fight (the combatants, the round, whose turn it is, the log) and its rules
 * (dmOS's conditions). dmOS keeps the real copy of all three and keeps this
 * one in step with it, part by part, the newer side winning
 * (utils/campaignData.ts).
 *
 * Stamped in writeKey and removeKey, which every path goes through: the
 * tracker, the bridge, a backup import, a crash reset. And only when a value
 * actually changes, so saving the same thing again can't make a part look
 * newer than it is.
 */
export type CampaignPart = "party" | "fight" | "rules";
export type CampaignStamps = Record<CampaignPart, number>;

/** Which part each campaign key belongs to, by its unprefixed name. */
const PART_OF: Record<string, CampaignPart> = {
  storedHeroes: "party",
  storedCombatants: "fight",
  roundNumber: "fight",
  currentTurnIndex: "fight",
  turnStartedAt: "fight",
  battleLog: "fight",
  conditionRules: "rules",
};

/** The campaign and part a storage key belongs to, or null for anything else. */
function stampedPart(key: string): { campaignId: string; part: CampaignPart } | null {
  const match = key.match(/^campaign:([a-z0-9-]+):(.+)$/);
  const part = PART_OF[match ? match[2] : key];
  return part ? { campaignId: match ? match[1] : DEFAULT_CAMPAIGN_ID, part } : null;
}

/** When each part of a campaign last changed here, 0 for a part never recorded. */
export function getCampaignStamps(campaignId: string): CampaignStamps {
  const stored = readJSON<Partial<Record<CampaignPart, unknown>> | null>(campaignKey("changeStamps", campaignId), null);
  const at = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);
  return { party: at(stored?.party), fight: at(stored?.fight), rules: at(stored?.rules) };
}

/** Record when a part last changed. The bridge sets dmOS's time on what it writes. */
export function setCampaignStamp(campaignId: string, part: CampaignPart, at: number): void {
  try {
    localStorage.setItem(
      campaignKey("changeStamps", campaignId),
      JSON.stringify({ ...getCampaignStamps(campaignId), [part]: at }),
    );
  } catch {
    /* Full or blocked storage. The change itself already went in, or failed on its own. */
  }
}

/** What a key holds now, for telling whether a write changes it. */
function current(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Write to localStorage, converting a full-quota failure into a typed error
 * callers can catch and report. Any other failure is logged and swallowed so a
 * blocked-storage browser doesn't take the whole app down.
 */
export function writeKey(key: string, value: string): void {
  if (campaignMovedOn()) return;
  const stamped = stampedPart(key);
  const before = stamped ? current(key) : null;
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    if (isQuotaError(error)) {
      throw new StorageQuotaError(
        "Your browser's storage is full. Delete a saved battle — especially one with a photo — and try again."
      );
    }
    console.error(`Error writing ${key}:`, error);
    return;
  }
  if (stamped && before !== value) setCampaignStamp(stamped.campaignId, stamped.part, Date.now());
}

function readJSON<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T) : fallback;
  } catch (error) {
    console.error(`Error loading ${key}:`, error);
    return fallback;
  }
}

/** Remove a key, stamping its campaign's part if it held anything. False if storage refused. */
export function removeKey(key: string): boolean {
  const stamped = stampedPart(key);
  const held = stamped ? current(key) !== null : false;
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.error(`Error clearing ${key}:`, error);
    return false;
  }
  if (stamped && held) setCampaignStamp(stamped.campaignId, stamped.part, Date.now());
  return true;
}

function readInt(key: string, fallback: number): number {
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return fallback;
    const parsed = parseInt(stored, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/* ------------------------------------------------------------------ heroes */

function storeHeroes(heroes: Hero[]): void {
  writeKey(STORAGE_KEYS.heroes, JSON.stringify(heroes ?? []));
}

function getHeroes(): Hero[] {
  return readJSON<Hero[]>(STORAGE_KEYS.heroes, []);
}

function clearHeroes(): void {
  removeKey(STORAGE_KEYS.heroes);
}

/* ---------------------------------------------------------------- monsters */

function storeMonsters(monsters: Monster[]): void {
  writeKey(STORAGE_KEYS.monsters, JSON.stringify(monsters ?? []));
}

function getMonsters(): Monster[] {
  return readJSON<Monster[]>(STORAGE_KEYS.monsters, []);
}

function clearMonsters(): void {
  removeKey(STORAGE_KEYS.monsters);
}

/* -------------------------------------------------------------- combatants */

function storeCombatants(combatants: Combatant[], round: number): void {
  writeKey(STORAGE_KEYS.combatants, JSON.stringify(combatants ?? []));
  writeKey(STORAGE_KEYS.round, round.toString());
}

function getCombatants(): Combatant[] {
  return readJSON<Combatant[]>(STORAGE_KEYS.combatants, []);
}

function getRoundNumber(): number {
  return readInt(STORAGE_KEYS.round, 0);
}

function storeTurnIndex(index: number): void {
  writeKey(STORAGE_KEYS.turnIndex, index.toString());
}

function getTurnIndex(): number {
  const parsed = readInt(STORAGE_KEYS.turnIndex, 0);
  return parsed >= 0 ? parsed : 0;
}

/**
 * When the current turn began, as an epoch millisecond stamp.
 *
 * The round number and the turn pointer were already persisted but this was
 * not, so reloading mid-fight put the turn timer back to "Advance the turn to
 * start the timer" while the rest of the battle carried on where it left off.
 */
function storeTurnStart(startedAt: number | null): void {
  if (startedAt === null) {
    removeKey(STORAGE_KEYS.turnStart);
    return;
  }
  writeKey(STORAGE_KEYS.turnStart, startedAt.toString());
}

function getTurnStart(): number | null {
  const parsed = readInt(STORAGE_KEYS.turnStart, 0);
  // A stamp in the future is a clock change, not a turn — start again.
  return parsed > 0 && parsed <= Date.now() ? parsed : null;
}

/* ---------------------------------------------------------------- the log */

/**
 * What happened during this battle.
 *
 * Stored beside the combatants rather than inside them: it belongs to the
 * fight, not to any one person in it, and a combatant who leaves should not
 * take the record of what they did with them.
 */
function storeBattleLog(log: LogEntry[]): void {
  writeKey(STORAGE_KEYS.battleLog, JSON.stringify(log ?? []));
}

function getBattleLog(): LogEntry[] {
  return readJSON<LogEntry[]>(STORAGE_KEYS.battleLog, []);
}

function clearCombatants(): void {
  removeKey(STORAGE_KEYS.combatants);
  removeKey(STORAGE_KEYS.round);
  removeKey(STORAGE_KEYS.turnIndex);
  removeKey(STORAGE_KEYS.turnStart);
  /* The log goes with the battle. Keeping it would put the last fight's
     history behind the next fight's button. */
  removeKey(STORAGE_KEYS.battleLog);
}

export {
  storeHeroes,
  getHeroes,
  clearHeroes,
  storeMonsters,
  getMonsters,
  clearMonsters,
  storeCombatants,
  getCombatants,
  storeBattleLog,
  getBattleLog,
  getRoundNumber,
  getTurnIndex,
  storeTurnIndex,
  getTurnStart,
  storeTurnStart,
  clearCombatants,
};

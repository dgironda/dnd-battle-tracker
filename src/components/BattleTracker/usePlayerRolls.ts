import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { announceTable, readRolls, ROLLS_KEY } from "../../utils/initiativeCall";
import type { InitiativeEntry } from "./InitiativeTable";
import { parseInitiative } from "../../utils/initiative";

/** How long after the DM's last keystroke their boxes are said to dmOS. */
const TYPED_WAIT_MS = 600;

/**
 * The initiative table's link to dmOS: while it's open, dmOS knows (and asks
 * the party for initiative in dmDM), and each player's total fills their
 * hero's box as they roll. A box the DM has typed in or rolled is the DM's:
 * a player's roll never overwrites it, but a newer roll of theirs replaces
 * their own last one.
 */
export function usePlayerRolls(entries: InitiativeEntry[], values: Record<string, string>, setValues: Dispatch<SetStateAction<Record<string, string>>>) {
  const openedAt = useRef(Date.now());
  const announcedAt = useRef(0);
  const fromPlayers = useRef(new Set<string>());
  const [, redraw] = useState(0);

  useEffect(() => {
    announcedAt.current = Date.now();
    announceTable(true, entries.filter((e) => e.type === "hero").map((e) => e.id), announcedAt.current);
    return () => announceTable(false, []);
  }, [entries]);

  // The DM's own boxes, said again as they change (a moment after the last
  // keystroke, so "17" isn't sent as "1" first): dmDM's line for that player
  // then shows the DM's number, and updates if the DM changes it.
  useEffect(() => {
    const heroes = entries.filter((e) => e.type === "hero").map((e) => e.id);
    const typed: Record<string, number> = {};
    for (const id of heroes) {
      const total = parseInitiative(values[id] ?? "");
      if (total !== null && !fromPlayers.current.has(id)) typed[id] = total;
    }
    const wait = window.setTimeout(() => announceTable(true, heroes, announcedAt.current, typed), TYPED_WAIT_MS);
    return () => window.clearTimeout(wait);
  }, [entries, values]);

  useEffect(() => {
    const heroes = entries.filter((e) => e.type === "hero").map((e) => e.id);
    const take = () => {
      const rolls = readRolls(openedAt.current);
      const theirs = heroes.filter((id) => rolls[id] !== undefined);
      if (!theirs.length) return;
      setValues((prev) => {
        const next = { ...prev };
        for (const id of theirs) {
          if ((prev[id] ?? "").trim() !== "" && !fromPlayers.current.has(id)) continue;
          next[id] = String(rolls[id]);
          fromPlayers.current.add(id);
        }
        return next;
      });
      redraw((n) => n + 1);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === ROLLS_KEY) take();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [entries, setValues]);

  return {
    /** Whether this box holds the player's own roll from dmDM. */
    isFromPlayer: (id: string) => fromPlayers.current.has(id),
    /** The DM typed or rolled in these boxes: theirs now. */
    takeOver: (ids: string[]) => ids.forEach((id) => fromPlayers.current.delete(id)),
  };
}

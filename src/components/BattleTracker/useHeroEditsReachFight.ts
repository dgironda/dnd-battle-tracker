import { useCallback, useEffect, useRef } from "react";
import type { Combatant, Hero } from "../../types/index";
import { HERO_STATS } from "../../utils/fightHistory";

/** What a hero's roster entry changes on their combatant; null for nothing. */
function heroPatch(c: Combatant, hero: Hero): Partial<Combatant> | null {
  const maxHp = hero.hp ?? c.maxHp;
  const patch: Partial<Combatant> = {};

  if (hero.name !== c.name) patch.name = hero.name;
  if (maxHp !== c.maxHp) patch.maxHp = maxHp;
  // Only ever downwards, and only when they are over the new ceiling.
  if (c.currHp > maxHp) patch.currHp = maxHp;

  for (const key of HERO_STATS) {
    const value = hero[key];
    if (typeof value === "number" && value !== c[key]) patch[key] = value;
  }
  const link = hero.link ?? "";
  if (link !== (c.link ?? "")) patch.link = link;

  return Object.keys(patch).length === 0 ? null : patch;
}

/**
 * Edits in the Hero Manager reach the hero who is already fighting.
 *
 * A combatant is a copy taken when the battle started, so fixing a typo in a
 * name or correcting an AC mid-session used to change the roster and leave
 * the tracker showing the old value until the next battle.
 *
 * Only what the Hero Manager owns is copied. The fight owns the rest, and
 * overwriting it here would undo the session: current hit points, temporary
 * hit points, conditions, death saves, the spent action/bonus/move/reaction
 * flags, and the rolled initiative all stay exactly as they are.
 *
 * Raising a hero's maximum does NOT heal them — a level-up gives you a
 * bigger pool, not a full one. Lowering it below where they currently are
 * does pull them down to the new maximum, because 40/20 is not a state the
 * rest of the app can draw.
 *
 * `overOurs` (useSharedFight): a fight from dmOS took the place of these edits
 * before they were announced, so the same heroes get them again. A druid's
 * Wild Shape sends both at once: the new AC here, and the form with the fight.
 */
export function useHeroEditsReachFight(
  heroes: Hero[],
  setCombatants: React.Dispatch<React.SetStateAction<Combatant[]>>,
  overOurs: number,
) {
  /** Who the last edits reached. */
  const reached = useRef<ReadonlySet<string>>(new Set());

  const reach = useCallback(
    (list: readonly Hero[], onReached?: (ids: ReadonlySet<string>) => void) => {
      if (list.length === 0) return;
      setCombatants((prev) => {
        const ids = new Set<string>();
        const next = prev.map((c) => {
          const hero = c.type === "hero" ? list.find((h) => h.id === c.id) : undefined;
          const patch = hero && heroPatch(c, hero);
          if (!patch) return c;
          ids.add(c.id);
          return { ...c, ...patch };
        });
        onReached?.(ids);
        // Returning the same array when nothing moved keeps this from looping
        // through the persistence effect and back.
        return ids.size > 0 ? next : prev;
      });
    },
    [setCombatants],
  );

  useEffect(() => {
    reach(heroes, (ids) => {
      reached.current = ids;
    });
  }, [heroes, reach]);

  const latest = useRef(heroes);
  latest.current = heroes;
  useEffect(() => {
    if (overOurs > 0) reach(latest.current.filter((h) => reached.current.has(h.id)));
  }, [overOurs, reach]);
}

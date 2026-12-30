/**
 * Working out what to call a batch of monsters being added to the roster.
 *
 * The rule a DM expects: the first Goblin is just "Goblin", and the moment a
 * second one arrives they become "Goblin 1" and "Goblin 2". The original is
 * the first of its kind, not a nameless one sitting beside a numbered set —
 * leaving "Goblin" next to "Goblin 1" reads as though the first is the odd one
 * out.
 *
 * Kept out of the component so it can be tested on its own. renumbered()
 * applies the rename; whoever's adding appends the new names.
 */
export interface NamingPlan {
  /** The roster entry to renumber, or null when nothing needs renaming. */
  renameFrom: string | null;
  /** What to call it instead. */
  renameTo: string | null;
  /** Names for the monsters being added, in order. */
  newNames: string[];
}

export function planMonsterNames(
  existing: readonly string[],
  baseName: string,
  howMany: number,
): NamingPlan {
  const names = new Set(existing);
  const plainNameTaken = names.has(baseName);

  // Only renumber the original when "<name> 1" is actually free — if the
  // roster already has one, the bare name is a deliberate separate entry and
  // renaming it would collide.
  const renameOriginal = plainNameTaken && !names.has(`${baseName} 1`);
  if (renameOriginal) {
    names.delete(baseName);
    names.add(`${baseName} 1`);
  }

  // Once any of its kind has a number, a new one gets one too: the third
  // Goblin is "Goblin 3", not a bare "Goblin" beside 1 and 2.
  const alone = !plainNameTaken && !existing.some((n) => n !== baseName && baseMonsterName(n) === baseName);

  const newNames: string[] = [];
  let next = 1;
  for (let i = 0; i < howMany; i++) {
    let candidate = howMany === 1 && alone ? baseName : `${baseName} ${next++}`;
    while (names.has(candidate)) {
      candidate = `${baseName} ${next++}`;
    }
    newNames.push(candidate);
    names.add(candidate);
  }

  return {
    renameFrom: renameOriginal ? baseName : null,
    renameTo: renameOriginal ? `${baseName} 1` : null,
    newNames,
  };
}

/** The roster with the first of its kind given its number, where the plan says to. */
export const renumbered = <M extends { name: string }>(roster: readonly M[], plan: NamingPlan): M[] =>
  roster.map((m) => (plan.renameFrom !== null && m.name === plan.renameFrom ? { ...m, name: plan.renameTo as string } : m));

/* ---------------------------------------------------------------------------
   EXPERIMENT: group initiative (see utils/experiments.ts)
   Delete this section with the flag.
   ------------------------------------------------------------------------ */

/**
 * "Goblin 2" -> "Goblin". The number this strips is the one planMonsterNames
 * put there, so the two functions have to agree about the shape: a space and
 * digits at the very end, nothing else.
 *
 * A name that is only digits keeps its name — "12" is a strange thing to call
 * a monster but it is not a numbered second copy of anything.
 */
export function baseMonsterName(name: string): string {
  const stripped = name.replace(/\s+\d+$/, "").trim();
  return stripped.length > 0 ? stripped : name;
}

/**
 * Group things by what kind of monster they are, keeping the order they came
 * in — the roster's order is the DM's order and reshuffling it here would
 * change which monster gets asked about first.
 */
export function groupByKind<T extends { name: string }>(items: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();

  for (const item of items) {
    const kind = baseMonsterName(item.name);
    const existing = groups.get(kind);
    if (existing) existing.push(item);
    else groups.set(kind, [item]);
  }

  return [...groups.values()];
}

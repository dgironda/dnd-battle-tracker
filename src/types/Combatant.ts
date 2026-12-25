export interface Combatant {
  id: string;
  name: string;
  link: string;

  type: 'hero' | 'monster';

  currHp: number;
  maxHp: number;
  tHp: number;

  initiative: number;
  init: number;

  action: boolean;
  bonus: boolean;
  move: boolean;
  reaction: boolean;

  conditions: string[];
  /**
   * The round each held condition began in, keyed by its name — so the tracker
   * can say "raging, 3 rounds". Optional: a battle saved before this existed
   * has none, and those start counting when it is next loaded. Maintained in
   * one place, by stampConditionRounds; see utils/conditionRounds.ts.
   */
  conditionSince?: Record<string, number>;
  deathsaves: boolean[];

  ac: number;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
  pp: number;

  stats?: string;
  hp?: number;
  notes?: string;

  /**
   * A hero's ally, put in the fight by dmOS from the player's sheet (an Echo
   * Knight's echo, a ranger's companion, a familiar, a summon): that hero's id.
   */
  owner?: string;
  /** Takes no turn of its own (an echo; a companion acting on its hero's turn): skipped when the turn passes, still hit and healed. */
  noTurn?: boolean;
  /**
   * The last hit taken, as dealt (before temp HP and 0), and when (ms). dmOS
   * passes it to a linked sheet with the vitals, so a hit on a hero already at
   * 0 still counts there as a failed death save (two on a crit). See stampHit.
   * `type`: the damage type picked in the HP window; `by`: the name of the
   * combatant whose turn it was, when not the one hit. Absent: not known.
   * dmOS adds `how` (a melee or ranged attack) and `parts` (each damage type's
   * share) when its swing card dealt the hit.
   */
  lastHit?: {
    amount: number;
    crit: boolean;
    at: number;
    type?: string;
    by?: string;
    kind?: 'attack' | 'save' | 'effect';
    how?: 'melee' | 'ranged';
    parts?: { type: string; amount: number }[];
  };
  /** A linked druid's Wild Shape, put here by dmOS from their sheet: the beast's name, AC and (2014) its own hit points. */
  form?: { name: string; ac: number; hp: number | null; maxHp: number | null };

  /* A monster's printed limits (see utils/statBlocks.ts). Each counts what
     has been spent, so a combatant from before these existed, or one with no
     stat block, is simply at full. */
  /** Legendary actions spent since its last turn began; passTurn clears it. */
  legendaryUsed?: number;
  /** Legendary Resistance spent today. */
  resistUsed?: number;
  /** Actions with a recharge that are spent, by name, until a roll brings them back. */
  spent?: string[];
}


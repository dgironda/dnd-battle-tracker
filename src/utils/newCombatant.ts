import type { Combatant, Hero, Monster } from "../types/index";

/**
 * A monster as it enters a fight: at full health, nothing spent, and on the
 * initiative it rolled.
 *
 * Starting a battle and adding a monster to one already running both build
 * this, and used to do it in two identical copies. (Heroes are built in two
 * different ways on purpose: joining a fight, or a battle dmOS starts, keeps a
 * hero's current hit points and conditions (heroAsTheyAre); starting one here
 * does not.)
 */
export function monsterCombatant(monster: Monster, initiative: number): Combatant {
  return {
    id: monster.id,
    name: monster.name,
    link: monster.link,
    type: "monster",
    currHp: monster.hp,
    maxHp: monster.hp,
    tHp: 0,
    initiative,
    action: false,
    bonus: false,
    move: false,
    reaction: false,
    conditions: monster.conditions ?? [],
    init: monster.init,
    deathsaves: [],
    ac: monster.ac,
    str: monster.str,
    dex: monster.dex,
    con: monster.con,
    int: monster.int,
    wis: monster.wis,
    cha: monster.cha,
    pp: monster.pp,
  };
}

/**
 * A hero entering a fight as they are now, hurt or not: joining one under way,
 * or a battle dmOS starts, where a dungeon wears the party down.
 */
export function heroAsTheyAre(hero: Hero, initiative: number): Combatant {
  return {
    id: hero.id,
    name: hero.name,
    link: hero.link,
    type: "hero",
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
}

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Hero, Monster } from "../types/index";
import {
  getHeroes,
  storeHeroes,
  getMonsters,
  storeMonsters,
  STORAGE_KEYS,
} from "../utils/LocalStorage";
import { normalizeHero, normalizeMonster } from "../utils/roster";

/**
 * One shared copy of the hero and monster rosters.
 *
 * These used to be per-component useState, so BattleTracker, HeroManager,
 * SBPopup and every HeroStatBlockHover row each held their own snapshot and
 * each wrote back to localStorage independently. Edits in one were invisible to
 * the others, which is why the tracker used to call getHeroes() on every single
 * render to work around it.
 */

interface RosterContextType {
  heroes: Hero[];
  setHeroes: React.Dispatch<React.SetStateAction<Hero[]>>;
  monsters: Monster[];
  setMonsters: React.Dispatch<React.SetStateAction<Monster[]>>;
  /** Re-read both rosters from storage — for imports that write it directly. */
  reloadRosters: () => void;
}

const RosterContext = createContext<RosterContextType | null>(null);

function loadHeroes(): Hero[] {
  return getHeroes().map(normalizeHero);
}

function loadMonsters(): Monster[] {
  return getMonsters().map(normalizeMonster);
}

export function RosterProvider({ children }: { children: React.ReactNode }) {
  const [heroes, setHeroes] = useState<Hero[]>(loadHeroes);
  const [monsters, setMonsters] = useState<Monster[]>(loadMonsters);

  /* The rosters as last read from storage. A roster that is still the one read
     is never written back: it's already there, and by the time the write ran
     something newer could be. dmOS sends one hero's damage and then the next's;
     writing back the first stamped it as the newest, and dmOS, taking the
     latest edit, lost the second hero's damage. A change made here is written as
     it's drawn (a layout effect), so nothing read in between can part the two. */
  const heroesRead = useRef(heroes);
  const monstersRead = useRef(monsters);

  const readHeroes = useCallback(() => setHeroes((heroesRead.current = loadHeroes())), []);
  const readMonsters = useCallback(() => setMonsters((monstersRead.current = loadMonsters())), []);

  useLayoutEffect(() => {
    if (heroes !== heroesRead.current) storeHeroes(heroes);
  }, [heroes]);

  useLayoutEffect(() => {
    if (monsters !== monstersRead.current) storeMonsters(monsters);
  }, [monsters]);

  const reloadRosters = useCallback(() => {
    readHeroes();
    readMonsters();
  }, [readHeroes, readMonsters]);

  // Keep other tabs of the app in step.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.heroes) readHeroes();
      if (e.key === STORAGE_KEYS.monsters) readMonsters();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [readHeroes, readMonsters]);

  const value = useMemo(
    () => ({ heroes, setHeroes, monsters, setMonsters, reloadRosters }),
    [heroes, monsters, reloadRosters]
  );

  return <RosterContext.Provider value={value}>{children}</RosterContext.Provider>;
}

function useRoster(): RosterContextType {
  const context = useContext(RosterContext);
  if (!context) throw new Error("useRoster must be used inside a RosterProvider");
  return context;
}

export const useHeroes = () => {
  const { heroes, setHeroes } = useRoster();
  return { heroes, setHeroes };
};

export const useMonsters = () => {
  const { monsters, setMonsters } = useRoster();
  return { monsters, setMonsters };
};

export const useReloadRosters = () => useRoster().reloadRosters;

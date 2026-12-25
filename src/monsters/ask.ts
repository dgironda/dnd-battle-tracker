/**
 * dmOS asking BattleTracker's window to open More Monsters. The bridge is a
 * page of its own, so it leaves word in localStorage: a window already open
 * hears the `storage` event, and one opening just after finds it waiting.
 */
import { useEffect } from 'react';

const ASK_KEY = 'openMoreMonsters';
/** How long a window has to open and find it. */
const FRESH_MS = 20_000;

export function askForMore(): void {
  localStorage.setItem(ASK_KEY, String(Date.now()));
}

/** Whether somebody just asked. Whoever opens More Monsters takes the ask with them (`takeAsk`). */
function asked(): boolean {
  const age = Date.now() - Number(localStorage.getItem(ASK_KEY));
  return age >= 0 && age < FRESH_MS;
}

export function takeAsk(): boolean {
  const waiting = asked();
  if (waiting) localStorage.removeItem(ASK_KEY);
  return waiting;
}

/** Runs `open` when dmOS asks, or has just asked. */
export function useAsked(open: () => void): void {
  useEffect(() => {
    if (asked()) open();
    const hear = (e: StorageEvent) => {
      if (e.key === ASK_KEY && e.newValue) open();
    };
    window.addEventListener('storage', hear);
    return () => window.removeEventListener('storage', hear);
  }, [open]);
}

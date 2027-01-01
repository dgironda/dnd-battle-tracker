// dmOS's "Start battle" (the Encounter Builder, a scene, Dungeon Digger): this
// window opens its initiative table for the heroes and monsters dmOS named.

import { useEffect, useState } from "react";
import { inDmos } from "../../utils/dmos";
import { BATTLE_KEY, readCallOff, takeBattleCall, type BattleCall } from "../../utils/initiativeCall";
import { whenStored } from "../../utils/storedElsewhere";

/**
 * Runs `start` when dmOS asks for a battle, or asked just before this window
 * opened, and `callOff` with the monsters' ids when it takes that back. Only the window inside dmOS answers, and only in the tab on screen:
 * BattleTracker open in a tab of its own would put the table where the DM isn't looking.
 */
export function useBattleCall(start: (call: BattleCall) => void, callOff: (monsters: string[]) => void): void {
  const [call, setCall] = useState<BattleCall | null>(null);

  useEffect(() => {
    if (!inDmos()) return;
    const take = () => {
      const next = document.visibilityState === "visible" ? takeBattleCall() : null;
      if (next) setCall(next);
    };
    take();
    return whenStored(BATTLE_KEY, take);
  }, []);

  useEffect(() => whenStored(BATTLE_KEY, () => callOff(readCallOff() ?? [])), [callOff]);

  /* Once it's drawn, so a party change dmOS sent just ahead of this is in too. */
  useEffect(() => {
    if (!call) return;
    setCall(null);
    start(call);
  }, [call, start]);
}

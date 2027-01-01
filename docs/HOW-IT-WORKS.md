# How BattleTracker works, in code

For whoever changes the code next. The first half follows a change from where it's made to where it ends up; the second lists the one function for each job, so nobody writes it twice. dmOS and Sheets each have their own `docs/HOW-IT-WORKS.md`.

## Where things are kept

| What | In memory | In the browser |
|---|---|---|
| The fight: who, whose turn, the round, the log | `components/BattleTracker/CombatContext.tsx` (`useCombat`) | `storeCombatants`, `storeTurnIndex`, `storeBattleLog` in `utils/LocalStorage.ts` |
| Heroes and monsters waiting for a fight | `hooks/rosterContext.tsx` (`useHeroes`, `useMonsters`) | `storeHeroes`, `storeMonsters` |
| Settings | `hooks/optionsContext.tsx` (`useGlobalContext`) | the `settings` key |
| Monsters added from books and files | `monsters/shelf.ts` | IndexedDB, with a list in localStorage |

Write with `writeKey` and `removeKey`: they stamp the campaign's part (party, fight or rules) with the time, which is how dmOS knows whose copy is newer. The bridge uses the `…Campaign…` versions, which take a campaign's id.

## How a change travels

**The DM changes a combatant.** `useCombatantEdits` makes the change and its log line and `CombatContext` keeps it. Each step is kept for Undo (`useFightHistory`), and `utils/fightSync.ts` announces the whole fight, so any other open tracker takes it.

**A hit.** `hitCombatant` (`utils/damage.ts`) is the one place damage is worked out: temporary hit points first, a druid's beast before the druid, death saves at 0. The HP window and the bridge both use it. It leaves `lastHit` on the combatant, which dmOS passes to the player's sheet.

**The turn.** `nextTurn` and `passTurn` (`utils/turnOrder.ts`) decide who's next, for the tracker (`useTurnFlow.ts`) and the bridge's `endTurn` alike.

**dmOS changes something.** It calls a method in `src/bridge.ts`, which checks what it was given and writes the campaign's keys. An open tracker hears that as a storage event (fightSync, the rosters, the condition rules). `BRIDGE_VERSION` goes up, with its test, when a method changes shape. What a tracker hears it never saves back: that would stamp an old copy as the newest edit, over whatever dmOS sent next.

**dmOS starts a battle.** The bridge's `startBattle` leaves word in storage (`callBattle` in `utils/initiativeCall.ts`), and the window inside dmOS takes it (`useBattleCall`) and opens the initiative table for the heroes and monsters dmOS named. `handleStartBattle` does both kinds of start: dmOS's keeps heroes' hit points, and joins a fight that's still on. Cancelling goes both ways: `callOffBattle` closes the table, and a table the DM cancels says which monsters it `dropped`.

**BattleTracker tells dmOS.** The bridge page hears every write as a storage event, waits a moment for a burst to settle, and posts `battleChanged`, `heroesChanged`, `rulesChanged` or `monstersChanged` with the part's stamp.

**Players watching a shared fight** (Battle Link, nothing to do with dmOS): `utils/playerView.ts` cuts the fight down to what players may see, `utils/roomHost.ts` sends it, `server/roomLogic.ts` checks and passes it on, `player/useRoomView.ts` shows it. `utils/roomProtocol.ts` is what may be said.

**Signing in.** `functions/api/patreon/exchange.ts` and `session.ts`, over `server/patreon.ts`. dmOS and Sheets read the same signed cookie.

## One function for each job

Look here, then `grep`, before writing a helper.

| Job | Use |
|---|---|
| Hear another tab, or dmOS, write a key | `whenStored` in `utils/storedElsewhere.ts` |
| Is this an object with fields? | `isFields` in `utils/checks.ts` |
| Capitals; "3 monsters" | `capital`, `howMany` in `utils/words.ts` |
| Escape backs out of a prompt | `useEscape` in `hooks/useEscape.ts` |
| Name the monsters being added ("Goblin 2") | `planMonsterNames`, then `renumbered`, in `utils/monsterNaming.ts` |
| Roll or read an initiative | `utils/initiative.ts` |
| Put a hero or a monster into a fight | `heroAsTheyAre`, `monsterCombatant` in `utils/newCombatant.ts`, then `joinFight` from `useCombat` |
| A line in the battle log, and its words | `makeEntry`, `appendEntry`, `describe` in `utils/battleLog.ts`; `logOf` in the bridge |
| Read a number, a modifier or a rating out of anybody's file | `monsters/numbers.ts` |
| Ask or tell the DM something | `notify`, `confirmDialog` in `utils/notify.tsx` |
| A JSON answer from `/api/patreon` | `json` in `server/answers.ts` |

Two things that look alike aren't always one thing. Leave them apart when they'd change for different reasons.

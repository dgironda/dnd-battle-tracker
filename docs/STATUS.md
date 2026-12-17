# BattleTracker status

Read at the start of a session; update before you finish. Newest first, one line each, what's still open only. Finished work lives in git log and PRs, not here. Delete lines that stop being true.

## Release

- 0.6.6 (2026-12-02). Live: battletracker.simulacrumtechnologies.com. Bridge v12.

## In flight

- 2026-12-16 · Full battle playthrough (claude/full-battle-tests): tested, PR open, awaiting the battle playthrough replay, then merge. The HP window asks a hero's hit kind (attack, save, other); a druid's Wild Shape beast shows on their row. Release after the rooms Worker and dmOS, before Sheets.
- 2026-12-16 · Battle pass 2 tested (PR from claude/battle-pass2-tests), not merged: lastHit keeps type and by (whose turn); the HP window's damage-type picker now shows for heroes too. No bridge bump. Release after the rooms Worker and dmOS, before Sheets.
- 2026-12-16 · Bridge answers everyone + 12px type floor: merged, not released. Release with dmOS's free desktop (Pages Functions too). Condition chips at 12px not seen on screen.
- UI/UX batch (tested, PR open): bestiary pp filled (monsters already in a roster keep their old 0), Share buttons renamed, Esc closes managers/stat panel from an empty box, turn-box hints. pp was pulled from a 5e.tools mirror: SRD monsters match the SRD exactly; non-SRD values come with the non-SRD bestiary (launch blocker). Needs a release.
- 2026-12-12 · Monster Manager search keys (arrows, Enter, Esc, exact names): tested. Needs a release. A made-up name still adds at 0 HP / 0 AC on purpose.
- `claude/dec8-initiative-typed` (untested, to the tests thread): the initiative table re-announces itself with the DM's own boxes (`typed`), so dmOS answers dmDM for them. Ships with dmOS batch 3; no bridge version bump (an optional field on the table event).
- `claude/bt-dead-turn-advances`: tested, in PR. A combatant killed on their own turn now passes the turn (it used to stall there). Merge and release wait on thacko.

## Loose ends

- HpChangeModal cognitive complexity 21 (fallow warning, not an error).
- The old-Firefox `:has()` split (`src/fixes/`) is tested against the CSS only, never in a real Firefox before 121.
- Bridge methods dmOS no longer calls: `saveHero`, `deleteHero`, `setVitals`, `setConditionRules` (dmOS writes whole parts with `putCampaignData` now). Check dmOS before removing; removing one is a bridge version bump.
- Non-SRD monsters still have no actions, resistances or legendary actions (only the SRD ones do, assets/statblocks/, built by tools/build-statblocks.mjs).

## Old branches

About 25 branches on GitHub were never merged and are a month or more old (`Analytics`, `BattleManager`, `DeathSaves`, `v.0.1` to `v.0.5.0`, and others). Ten more are already merged into `master`. Ignore them unless the owner points you at one; cleanup waits on the owner's go-ahead.

## Known broken

- Nothing logged.

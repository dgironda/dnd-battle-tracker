# BattleTracker status

Read at the start of a session; update before you finish. Newest first, one line each, what's still open only. Finished work lives in git log and PRs, not here. Delete lines that stop being true.

## Release

- 0.6.6 (2026-12-02). Live: battletracker.simulacrumtechnologies.com. Bridge v12.

## In flight

- `claude/project-thread-tg7c2x` (to the tests thread): Monster Manager search, arrow keys light a suggestion, Enter adds it (or the exact-name bestiary monster), Esc closes the list. A made-up name still adds at 0 HP / 0 AC.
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

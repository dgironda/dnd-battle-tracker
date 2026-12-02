# BattleTracker status

Read at the start of a session; update before you finish. Newest first, one line each, what's still open only. Finished work lives in git log and PRs, not here. Delete lines that stop being true.

## Release

- 0.6.5 (2026-11-19). Live: battletracker.simulacrumtechnologies.com. Bridge v11.

## In flight

- `claude/bt-qol-dec1`: tested, in PR with dmOS's `claude/dmos-monster-library-per-campaign` (bridge v12; merge and deploy together). Each dmOS campaign starts with an empty monster library: old monsters stay under "BattleTracker on its own"; Copy to campaign moves them.

## Loose ends

- HpChangeModal cognitive complexity 21 (fallow warning, not an error).
- The old-Firefox `:has()` split (`src/fixes/`) is tested against the CSS only, never in a real Firefox before 121.
- Bridge methods dmOS no longer calls: `saveHero`, `deleteHero`, `setVitals`, `setConditionRules` (dmOS writes whole parts with `putCampaignData` now). Check dmOS before removing; removing one is a bridge version bump.
- Non-SRD monsters still have no actions, resistances or legendary actions (only the SRD ones do, assets/statblocks/, built by tools/build-statblocks.mjs).

## Old branches

About 25 branches on GitHub were never merged and are a month or more old (`Analytics`, `BattleManager`, `DeathSaves`, `v.0.1` to `v.0.5.0`, and others). Ten more are already merged into `master`. Ignore them unless the owner points you at one; cleanup waits on the owner's go-ahead.

## Known broken

- Nothing logged.

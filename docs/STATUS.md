# BattleTracker status

Read at the start of a session; update before you finish. Newest first, one line each, what's still open only. Finished work lives in git log and PRs, not here. Delete lines that stop being true.

## Release

- 1.0.5 (aebbd0c) is live since 2026-12-31, with all three apps at 1.0.5 and both rooms Workers up to date.

## Merged or ready, not live yet

- dmOS's Start battle (merged) opens the initiative table here. Deploy this before dmOS.
- Cancelling that table also clears the dungeon room, and Never mind there closes the table: bridge v16, branch `claude/project-thread-lcw3j6` here and in dmOS, tested Jan 1. Deploy before dmOS.

## Open, by feature (all live)

- More Monsters: added monsters aren't in Download everything or Send to a DM's link; about 400 saves in odd wording stay text in dmOS, with no save card. A book's license asks for its credit wherever its monsters show: keep `credit` on rows and blocks.
- Healing a druid at full hit points doesn't heal their beast. Undo also takes back what a player's sheet changed, so a hero's Concentrating can differ from their sheet.
- Monsters already in a roster from before the bestiary had passive Perception keep their old 0. A made-up monster name still adds at 0 HP / 0 AC on purpose.
- Not tried in real Safari: the battle table's dark ink (#47), More Monsters, the drawn buttons (#34), and the Hero and Monster Manager banners (#35).

## Loose ends

- The old-Firefox `:has()` split (`src/fixes/`) is tested against the CSS only, never in a real Firefox before 121.
- Bridge methods dmOS no longer calls: `saveHero`, `deleteHero`, `setVitals`, `setConditionRules` (dmOS writes whole parts with `putCampaignData` now). Check dmOS before removing; removing one is a bridge version bump.

## Old branches

About 25 branches on GitHub were never merged and are a month or more old (`Analytics`, `BattleManager`, `DeathSaves`, `v.0.1` to `v.0.5.0`, and others). Ten more are already merged into `master`. Ignore them unless the owner points you at one; cleanup waits on the owner's go-ahead.

## Known broken

- One test spun at full CPU for 28 minutes during the first 1.0.4 deploy try (Dec 30). Never seen since, cause unknown; not known whether it's in the app. If it returns, the run stops in about a minute and prints STUCK TEST with the file and lines: keep that output.

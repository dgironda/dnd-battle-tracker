# BattleTracker status

Read at the start of a session; update before you finish. Newest first, one line each, what's still open only. Finished work lives in git log and PRs, not here. Delete lines that stop being true.

## Release

- 1.0.1 (f9253a1) is live since 2026-12-27, with all three apps at 1.0.1 (the rooms Workers had no changes). Everything merged before it went out: lines below that say "not deployed", "needs a deploy" or "needs a release" are done, and only what they call open still counts.

## In flight

- 2026-12-29 · Security sweep: Battle Link rooms cap a socket's message rate (server/roomLogic overRate) so a free-claimed room can't be flooded with storage writes; /relay now strips Set-Cookie and adds nosniff. Tested (#46), waits for thacko. Release needs the rooms Worker (server/) and Pages.
- 2026-12-25 · MPMB's name is out of More Monsters' file instructions and errors: tested (#44), waits for thacko. Open, thacko's call: the credits in About and over "A few from each".
- 2026-12-25 · Whole open books in More Monsters (#42, tested): 8 from Open5e's GitHub, credits in public/monster-licenses.html. A book's license asks for its credit wherever its monsters show: keep `credit` on rows and blocks. Open: about 400 saves in odd wording stay text in dmOS, with no save card.
- 2026-12-25 · More Monsters (#42, tested): books from MPMB's GitHub, the DM's own CSV, JSON or script, bridge v14, D&D Beyond look-ups; only the SRD's monsters stay in the lists. Release before dmOS. Open: added monsters aren't in Download everything or Send to a DM's link. Safari not tried.
- 2026-12-24 · Big battle test fixes (#40, with dmOS #94 and Sheets #98): tested, waits for thacko. No bridge bump. Release with dmOS, Sheets and the rooms Worker. Open: healing a druid at full hit points doesn't heal their beast; Undo also takes back what a player's sheet changed, so a hero's Concentrating can differ from their sheet.
- 2026-12-24 · /api/patreon/session says `team: true` for our own team, so Sheets can keep the team's visits apart (#39, tested). Release before Sheets.
- 2026-12-24 · Sign-in no longer asks Patreon for the person's name (the privacy page said it didn't). Merged (#38); needs a release. Not tried against the real Patreon: sign in once after the release.
- 2026-12-23 · Two open BattleTrackers undid each other's changes, the turn included. Each now follows the others (utils/fightSync.ts). Tested (#37) in Chromium, Firefox and Safari's engine, not the Safari app; merged. No bridge bump. Needs a release.
- 2026-12-23 · The team list from dmOS's dashboard (KV binding TEAM_LIST): tested with dmOS in wrangler dev (#36), merged. Needs a release before dmOS deploys, or people added there get dmOS's perks only.
- 2026-12-23 · Safari's shrunken Hero and Monster Manager banners and missing About button, and the reminder over a death save's Success button (#35): merged, needs a release. Look at the banners once in Safari.
- 2026-12-23 · Button pass (#34): dmOS-era buttons in the drawn style, round focus rings, Copy to campaign opens at the click. Merged, needs a release. Not tried in Safari or Firefox.
- 2026-12-22 · Rules quick wins: merged (#33), bridge v13. Release this before dmOS deploys (with an older bridge dmOS only shows no stat block help).
- 2026-12-16 · Battle pass 2 tested (PR from claude/battle-pass2-tests), not merged: lastHit keeps type and by (whose turn); the HP window's damage-type picker now shows for heroes too. No bridge bump. Release after the rooms Worker and dmOS, before Sheets.
- 2026-12-16 · Bridge answers everyone + 12px type floor: merged, not released. Release with dmOS's free desktop (Pages Functions too). Condition chips at 12px not seen on screen.
- UI/UX batch (tested, PR open): bestiary pp filled (monsters already in a roster keep their old 0), Share buttons renamed, Esc closes managers/stat panel from an empty box, turn-box hints. pp was pulled from a 5e.tools mirror: SRD monsters match the SRD exactly. Needs a release.
- 2026-12-12 · Monster Manager search keys (arrows, Enter, Esc, exact names): tested. Needs a release. A made-up name still adds at 0 HP / 0 AC on purpose.
- `claude/dec8-initiative-typed` (untested, to the tests thread): the initiative table re-announces itself with the DM's own boxes (`typed`), so dmOS answers dmDM for them. Ships with dmOS batch 3; no bridge version bump (an optional field on the table event).
- `claude/bt-dead-turn-advances`: tested, in PR. A combatant killed on their own turn now passes the turn (it used to stall there). Merge and release wait on thacko.

## Loose ends

- HpChangeModal cognitive complexity 21 (fallow warning, not an error).
- The old-Firefox `:has()` split (`src/fixes/`) is tested against the CSS only, never in a real Firefox before 121.
- Bridge methods dmOS no longer calls: `saveHero`, `deleteHero`, `setVitals`, `setConditionRules` (dmOS writes whole parts with `putCampaignData` now). Check dmOS before removing; removing one is a bridge version bump.

## Old branches

About 25 branches on GitHub were never merged and are a month or more old (`Analytics`, `BattleManager`, `DeathSaves`, `v.0.1` to `v.0.5.0`, and others). Ten more are already merged into `master`. Ignore them unless the owner points you at one; cleanup waits on the owner's go-ahead.

## Known broken

- Nothing logged.

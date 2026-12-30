// The colour behind a combatant's hit points in the battle table, and when they
// count as bloodied. Pure.

/** Bloodied is half or less, the same line playerView.ts draws. */
export function isBloodied(currHp: number, maxHp: number): boolean {
  return maxHp > 0 && currHp <= maxHp / 2;
}

/** How red the HP plaque goes: parchment at full health, a blush down to half, then deep red to #880808 at none. */
export function hpTint(currHp: number, maxHp: number): string {
  // At full health the plaque shows through untouched. Painting parchment
  // over parchment would otherwise leave a faint rectangle wherever the two
  // tones did not match exactly.
  if (maxHp === 0 || currHp >= maxHp) return "transparent";

  const left = Math.max(0, Math.min(1, currHp / maxHp));

  // Two slopes with a step at bloodied, not one ramp: halfway between
  // parchment and #880808 is a mid pink that neither dark nor pale ink reads
  // on. The blush stays light enough for the plaque's dark ink, and the deep
  // red starts dark enough for the pale one. The same in both themes, because
  // the plaque is drawn artwork and does not follow the theme.
  return isBloodied(currHp, maxHp)
    ? mixRgb([0x88, 0x08, 0x08], [0xa3, 0x2a, 0x28], left * 2)
    : mixRgb([0xd6, 0xa5, 0x9f], [0xf8, 0xf2, 0xeb], left * 2 - 1);
}

type Rgb = [number, number, number];

/** `from` at 0, `to` at 1. */
function mixRgb(from: Rgb, to: Rgb, share: number): string {
  return `rgb(${from.map((channel, i) => Math.round(channel + (to[i] - channel) * share)).join(", ")})`;
}

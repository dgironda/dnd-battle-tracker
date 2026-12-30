// Hit points in the battle table can be read at every step of the way down (src/utils/hpTint.ts), with the inks
// index.css gives them, and turn bloodied where the players' view says so.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hpTint, isBloodied } from "../src/utils/hpTint";
import { hpBand } from "../src/utils/playerView";

const css = readFileSync("src/index.css", "utf8");
const ink = (name: string) => css.match(new RegExp(`--color-${name}: #(\\w{6})`))![1].match(/../g)!.map((h) => parseInt(h, 16));

const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((c) => c / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("hit points in the battle table", () => {
  it("reads clearly on its tint, however hurt", () => {
    const [dark, pale] = [ink("plaque-ink"), ink("hpbloodied")];
    for (let hp = 0; hp < 200; hp++) {
      const tint = hpTint(hp, 200).match(/\d+/g)!.map(Number);
      // 4.5 to 1 is the least that's easy to read.
      expect(contrast(tint, isBloodied(hp, 200) ? pale : dark), `${hp} of 200`).toBeGreaterThan(6);
    }
  });

  it("isn't tinted unhurt, over the top, or with no hit points to lose", () => {
    expect([hpTint(22, 22), hpTint(30, 22), hpTint(0, 0)]).toEqual(["transparent", "transparent", "transparent"]);
    expect(isBloodied(0, 0)).toBe(false);
    expect(hpTint(-5, 20)).toBe(hpTint(0, 20));
  });

  it("is bloodied from exactly half, as players see it", () => {
    for (const [hp, max] of [[12, 22], [11, 22], [10, 21], [11, 21], [1, 1], [1, 2]]) {
      expect(isBloodied(hp, max), `${hp} of ${max}`).toBe(["bloodied", "critical"].includes(hpBand(hp, max)));
    }
  });
});

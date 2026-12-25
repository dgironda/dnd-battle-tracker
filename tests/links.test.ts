/** @vitest-environment jsdom */
import { describe, it, expect } from "vitest";
import { lookupLink, readLookup, safeLink, statBlockLink } from "../src/utils/links";

/**
 * A monster's stat-block link goes straight into an href, and it comes from
 * whoever typed it: the DM, a shared encounter, a backup file somebody sent.
 */
describe("safeLink", () => {
  it("keeps ordinary web links", () => {
    expect(safeLink("https://www.dndbeyond.com/monsters/goblin")).toBe(
      "https://www.dndbeyond.com/monsters/goblin",
    );
    expect(safeLink("http://example.com/owlbear")).toBe("http://example.com/owlbear");
  });

  it("refuses anything that would run or open something instead", () => {
    for (const link of [
      "javascript:alert(document.domain)",
      " JavaScript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
    ]) {
      expect(safeLink(link)).toBe("");
    }
  });

  it("gives nothing for nothing, and for things that are not links", () => {
    expect(safeLink("")).toBe("");
    expect(safeLink(undefined)).toBe("");
    expect(safeLink(42)).toBe("");
  });
});

/**
 * Rosters, saved battles, backups and shared encounters still hold the lists'
 * old 5e.tools links, some (before 0.5.3) with the creature's whole tag list
 * where its book belongs. All of them become today's: a search for the name on
 * D&D Beyond, with the edition after the "#" for finding the stat block.
 */
describe("statBlockLink", () => {
  const OLD_SKELETON =
    "https://5e.tools/bestiary.html#skeleton_['creature', 'mm', 'undead', 'cr 1/4', 'medium']";
  const SKELETON = "https://www.dndbeyond.com/monsters?filter-search=skeleton#2014";

  it("looks an old link's monster up by name, broken ones and ones a browser has escaped included", () => {
    expect(statBlockLink("https://5e.tools/bestiary.html#skeleton_mm")).toBe(SKELETON);
    expect(statBlockLink(OLD_SKELETON)).toBe(SKELETON);
    expect(statBlockLink(safeLink(OLD_SKELETON))).toBe(SKELETON);
    expect(statBlockLink("https://5e.tools/bestiary.html#adult%20red%20dragon_xmm")).toBe(
      "https://www.dndbeyond.com/monsters?filter-search=adult%20red%20dragon#2024",
    );
  });

  it("is the same when it's read again", () => {
    const link = lookupLink("Will-o'-Wisp & Co #1", "2024");
    expect(statBlockLink(link)).toBe(statBlockLink(statBlockLink(link)));
    expect(readLookup(link)).toEqual({ name: "will-o'-wisp & co #1", edition: "2024" });
  });

  it("tells the 2024 books by their x, all but Xanathar's", () => {
    const edition = (book: string) => readLookup(`https://5e.tools/bestiary.html#tiny%20servant_${book}`)?.edition;
    expect([edition("xmm"), edition("XPHB"), edition("xge"), edition("vgm")]).toEqual(["2024", "2024", "2014", "2014"]);
  });

  it("leaves other pages as they are, and a site's bare front page is no link", () => {
    expect(statBlockLink("https://www.dndbeyond.com/monsters/goblin")).toBe("https://www.dndbeyond.com/monsters/goblin");
    expect(readLookup("https://www.dndbeyond.com/monsters/goblin")).toBeNull();
    expect(statBlockLink("https://5e.tools")).toBe("");
  });

  it("is as strict as safeLink about what it lets through", () => {
    expect(statBlockLink("javascript:alert(1)")).toBe("");
    expect(statBlockLink("javascript:alert(1)/bestiary.html#skeleton_mm")).toBe("");
    expect(statBlockLink(undefined)).toBe("");
  });
});

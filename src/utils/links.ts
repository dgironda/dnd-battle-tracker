/** Outbound links that appear in more than one place. */
export const DISCORD_URL = "https://discord.gg/m4AnYSDueM";

/**
 * The channel a crash report goes to.
 *
 * A `discord.com/channels/...` link resolves straight to the channel — but only
 * for somebody who is already in the server. For everybody else it is a dead
 * end, which is the worst possible ending for a page whose entire job is to get
 * the report posted. So the crash card offers both: this as the button, and the
 * invite above as the way in for anyone not in yet.
 */
export const DISCORD_BUG_CHANNEL_URL =
  "https://discord.com/channels/1427146865509531738/1427146866780278832";

/** Named on the card, so it is findable even if the deep link is not followed. */
export const DISCORD_BUG_CHANNEL = "#bt-bug-reports";

/**
 * A link that is safe to put in an href we render, or "" if it is not.
 *
 * Only http(s). A monster's stat-block link comes from whoever typed it — the
 * DM, a shared encounter, a backup file somebody sent — and a `javascript:`
 * one would run as this site when clicked. The CSP already refuses to run
 * those; this makes the link itself never reach the page either.
 */
export function safeLink(link: unknown): string {
  if (typeof link !== "string" || link === "") return "";
  try {
    const url = new URL(link, window.location.origin);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

/** The page to look a monster up on: D&D Beyond's own search, by its name. The edition rides along after the "#". */
export function lookupLink(name: string, edition?: "2014" | "2024"): string {
  return `https://www.dndbeyond.com/monsters?filter-search=${encodeURIComponent(name)}${edition ? `#${edition}` : ""}`;
}

/** What a look-up link says: the monster's name in lower case, and its edition when the link knows it. */
export interface Lookup {
  name: string;
  edition?: "2014" | "2024";
}

/* The links the lists had until 1.0: "…/bestiary.html#adult%20red%20dragon_mm",
   the name then the book, where a 2024 book starts with x. Monsters saved
   before 0.5.3 have the whole tag list where the book goes,
   "#skeleton_['creature', 'mm', 'undead', …]", plain or as a browser escapes it. */
const OLD_LINK = /\/bestiary\.html#(.+)$/i;
const OLD_BOOK = /_([a-z0-9]+)$/i;
const BROKEN_BOOK = /_\[(?:\s|%20)*(?:'|%27)creature(?:'|%27),(?:\s|%20)*(?:'|%27)([a-z0-9]+)(?:'|%27)[^\]]*\]$/i;

function unescaped(words: string): string {
  try {
    return decodeURIComponent(words);
  } catch {
    return words;
  }
}

function oldLookup(link: string): Lookup | null {
  const fragment = link.match(OLD_LINK)?.[1].replace(BROKEN_BOOK, "_$1");
  if (!fragment) return null;
  const book = fragment.match(OLD_BOOK)?.[1];
  return {
    name: unescaped(fragment.replace(OLD_BOOK, "")).toLowerCase(),
    ...(book ? { edition: /^x/i.test(book) && !/^xge$/i.test(book) ? "2024" : "2014" } : {}),
  };
}

/** Which monster a link looks up, today's kind or the old one; null for any other link. */
export function readLookup(link: unknown): Lookup | null {
  if (typeof link !== "string") return null;
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  const name = url.hostname === "www.dndbeyond.com" && url.pathname === "/monsters" ? url.searchParams.get("filter-search") : null;
  if (!name) return oldLookup(link);
  const edition = url.hash.slice(1);
  return { name: name.toLowerCase(), ...(edition === "2014" || edition === "2024" ? { edition } : {}) };
}

/**
 * Where a monster's name leads, made safe. A monster saved with the lists' old
 * link is looked up on D&D Beyond like the rest, and a site's bare front page
 * (which made-up monsters were given until 1.0) is no link at all. Anything
 * else somebody typed goes through safeLink untouched.
 */
export function statBlockLink(link: unknown): string {
  const safe = safeLink(link);
  if (!safe) return "";
  const lookup = readLookup(link);
  if (lookup) return lookupLink(lookup.name, lookup.edition);
  const { pathname, search, hash } = new URL(safe);
  return pathname === "/" && !search && !hash ? "" : safe;
}

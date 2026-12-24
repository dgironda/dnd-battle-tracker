/**
 * GET    /api/patreon/session → { isSupporter, personId, team? }
 * DELETE /api/patreon/session → signs out
 *
 * This is what makes the gate real. The browser no longer decides whether it is
 * a supporter by reading its own localStorage; it asks, and the answer comes
 * from verifying a signature the browser cannot produce.
 *
 * An unsigned-in visitor is not an error — this answers 200 with
 * `isSupporter: false`, because "no" is a perfectly good answer to the
 * question and a 401 would make every first visit look like a fault.
 *
 * `team` is there only for our own team, and true: Sheets, which asks here who
 * someone is, keeps the team's visits apart from everyone else's.
 */

import {
  cookieFrom,
  onTheTeam,
  readSession,
  SESSION_COOKIE,
  signOutCookies,
  type PatreonEnv,
} from "../../../server/patreon";

interface Env extends PatreonEnv {
  PATREON_SESSION_SECRET?: string;
}

const ANONYMOUS = { isSupporter: false, personId: null, available: true };

/**
 * The server cannot answer the question at all.
 *
 * This is NOT the same as "not a supporter", and conflating the two is what
 * took the supporter perks off every paying patron the first time this shipped
 * without its secrets. A misconfigured server told everyone they had never paid
 * and offered them the sign-in that was itself broken.
 *
 * `available: false` lets the client say "we cannot check right now" instead,
 * which is both true and something a patron can act on.
 */
const UNAVAILABLE = { isSupporter: false, personId: null, available: false };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const secret = env.PATREON_SESSION_SECRET;
  if (!secret) {
    console.error("[patreon] PATREON_SESSION_SECRET is not set — nobody can be verified.");
    return json(UNAVAILABLE);
  }

  const token = cookieFrom(request.headers.get("Cookie"), SESSION_COOKIE);
  const session = await readSession(token, secret);
  if (!session) return json(ANONYMOUS);

  const team = await onTheTeam(session.userId, env);
  return json({
    isSupporter: session.isSupporter || team,
    personId: `patreon:${session.userId}`,
    ...(team && { team }),
  });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request }) => {
  return json(ANONYMOUS, signOutCookies(new URL(request.url)));
};

function json(body: unknown, cookies: string[] = []): Response {
  const headers = new Headers({
    "Content-Type": "application/json",
    /* Never cached: a shared cache holding one visitor's answer and serving
       it to the next would hand out somebody else's supporter status. */
    "Cache-Control": "no-store, private",
  });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

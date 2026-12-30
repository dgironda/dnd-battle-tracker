/** A JSON answer from /api/patreon, with any cookies it sets. Never kept by a
 *  cache, ours or a proxy's: one visitor's supporter status served to the next
 *  would hand out somebody else's. */
export function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store" });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

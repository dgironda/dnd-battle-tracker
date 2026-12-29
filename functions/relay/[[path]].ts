/**
 * PostHog, served from our own domain.
 *
 * PostHog's warning is accurate: requests to `*.i.posthog.com` are on every
 * mainstream blocklist, so a real share of events never leave the browser and
 * the numbers quietly under-report. Routing them through this origin makes them
 * first-party and they arrive.
 *
 * Two things worth being straight about. This exists to get past ad blockers —
 * that is the whole point of it, it is PostHog's own documented setup, and it
 * measures our own product on our own site. And it does not change what is
 * collected: the payloads are the same ones `src/utils/telemetry.ts` builds, and
 * the `before_send` scrubber still runs in the browser before anything is sent.
 * If you have EU visitors, a proxy does not remove a consent obligation that
 * would otherwise apply — it only changes the hostname the request goes to.
 *
 * The route is `/relay/*`. The prefix is arbitrary and is deliberately not
 * "ingest" or "ph", which are conventional enough that blocklists have started
 * matching the path as well as the host. If this one ever gets listed, change
 * the directory name and `api_host` in src/utils/telemetry.ts together —
 * nothing else knows about it.
 *
 * Note the cost side: every capture now goes through a Pages Function, so
 * analytics traffic counts against the project's function invocations rather
 * than PostHog's servers. That allowance is shared with Patreon sign-in and
 * dmOS, so `RELAY_LIMITS` in src/utils/telemetry.ts keeps posthog-js to what
 * the tracker uses. Check it before switching anything on in PostHog's
 * project settings.
 */

/** Where events, feature flags and session data go. */
const API_HOST = "us.i.posthog.com";

/** Where posthog-js fetches its own extra bundles and remote config from. */
const ASSET_HOST = "us-assets.i.posthog.com";

/*
 * The only paths posthog-js calls, by first segment — read out of posthog-js
 * itself (its `endpointFor` calls). Anything else is refused.
 *
 * This used to forward any path with any method, which made it an open door
 * to the whole of PostHog's API from this domain, and a way for a script to
 * spend this project's Functions quota — shared with Patreon sign-in and the
 * player link — on traffic that has nothing to do with the tracker.
 *
 * If PostHog stops receiving something after a posthog-js upgrade, look for
 * 404s under /relay in the browser's network tab: a new endpoint goes here.
 */
const INGEST = new Set(["e", "i", "s", "flags", "decide", "batch"]);
/* The public, token-keyed reads under /api/. Not the rest of PostHog's API,
   which is keyed by personal API keys and has no business coming through. */
const PUBLIC_API = new Set(["surveys", "early_access_features", "product_tours", "web_experiments"]);
/* CDN files: the extension bundles (/static/) and remote config (/array/). */
const ASSETS = new Set(["static", "array"]);

const METHODS = new Set(["GET", "HEAD", "POST"]);

/** Which PostHog host a path belongs to, or null for one posthog-js never asks for. */
function destination(segments: string[]): string | null {
  const [first, second] = segments;
  if (ASSETS.has(first)) return ASSET_HOST;
  if (INGEST.has(first)) return API_HOST;
  if (first === "api" && PUBLIC_API.has(second)) return API_HOST;
  return null;
}

export const onRequest: PagesFunction = async (context) => {
  const { request, params, waitUntil } = context;

  if (!METHODS.has(request.method)) {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD, POST" } });
  }

  /* `[[path]]` is a catch-all, so this arrives as an array of segments. */
  const segments = Array.isArray(params.path)
    ? params.path
    : params.path
      ? [params.path]
      : [];
  const host = destination(segments);
  if (!host) return new Response("Not found", { status: 404 });

  const url = new URL(request.url);
  const upstream = `https://${host}/${segments.map(encodeURIComponent).join("/")}${url.search}`;

  if (host === ASSET_HOST) {
    return retrieveStatic(request, upstream, waitUntil);
  }
  return forward(request, upstream);
};

/**
 * Pass the capture through.
 *
 * The cookie header is dropped deliberately, following PostHog's own worker
 * example: PostHog identifies a visitor from the payload, not from a cookie, so
 * forwarding this origin's cookies would send them data they neither need nor
 * asked for. The `Host` header goes too — the runtime sets it from the URL, and
 * leaving ours on it makes the upstream request inconsistent. And
 * `Authorization`: posthog-js never sends one (the project token rides in the
 * payload), so a request carrying one is somebody using this domain to reach
 * PostHog with a key of their own.
 */
async function forward(request: Request, upstream: string): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  headers.delete("host");

  const response = await fetch(upstream, {
    method: request.method,
    headers,
    /* GET and HEAD must not carry one, and passing null is not the same as
       omitting it in every runtime. */
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
  });
  return sealed(response);
}

/**
 * The upstream response, made safe to hand back from our own origin: any
 * `Set-Cookie` PostHog sent is dropped (nothing on this site reads a PostHog
 * cookie, and we don't want one planted under our domain), and the response is
 * marked not to be sniffed into a different type than it was sent as. The
 * `/array/` and `/static/` paths serve JavaScript, so they are served from our
 * origin; this keeps the browser from treating any of it as something it isn't.
 */
function sealed(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.delete("set-cookie");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Serve a PostHog script, from the edge cache where possible.
 *
 * These are immutable, versioned bundles, so the first visitor in a region pays
 * for the fetch and everybody after them gets it from Cloudflare. Without this
 * the proxy would add a round trip to every page load, which would be a poor
 * trade for better numbers.
 */
async function retrieveStatic(
  request: Request,
  upstream: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Response> {
  const cache = caches.default;
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = sealed(await fetch(upstream));
  /* Only cache a good answer: caching a 500 would pin the outage in place. */
  if (response.ok) {
    waitUntil(cache.put(request, response.clone()));
  }
  return response;
}

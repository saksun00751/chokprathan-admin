import "server-only";

/**
 * The game aggregator (AMB SuperAPI, seamless wallet). Only the back office calls it; the member
 * site receives its callbacks and holds the signature key. Configured through the environment:
 *   AMB_API_URL       https://test.ambsuperapi.com (staging) or the production URL from AMB
 *   AMB_AGENT         agent username
 *   AMB_API_KEY       API key from the AMB agent profile
 *   AMB_USER_PREFIX   prefix of members' game usernames (default "cp"; same as the member app)
 *   AMB_CURRENCY      default THB (same as the member app)
 * Nothing here is ever logged with the key: an AMB 401 echoes it back.
 */

const env = () => ({
  url: (process.env.AMB_API_URL ?? "").trim().replace(/\/+$/, ""),
  agent: (process.env.AMB_AGENT ?? "").trim(),
  key: (process.env.AMB_API_KEY ?? "").trim(),
  prefix: ((process.env.AMB_USER_PREFIX || "cp").toLowerCase().replace(/[^a-z0-9]/g, "") || "cp").slice(0, 8),
  currency: (process.env.AMB_CURRENCY || "THB").trim().toUpperCase(),
});

export const ambReady = () => {
  const c = env();
  return !!(c.url && c.agent && c.key);
};
export const ambPrefix = () => env().prefix;

/** What staff may see of the connection: never the agent or the key. */
export function ambStatus() {
  const c = env();
  let host: string | null = null;
  try {
    host = new URL(c.url).host;
  } catch {
    host = null;
  }
  return { ready: ambReady(), host, prefix: c.prefix, currency: c.currency };
}

/** What to register as the callback URL in the aggregator's back office: the member site's /api/amb. */
export function ambCallbackUrl(site: string | undefined): string | null {
  try {
    const u = new URL((site ?? "").trim());
    return u.protocol === "https:" || u.protocol === "http:" ? `${u.origin}${u.pathname.replace(/\/+$/, "")}/api/amb` : null;
  } catch {
    return null;
  }
}

export class AmbError extends Error {}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const c = env();
  if (!ambReady()) throw new AmbError("AMB is not configured");
  let res: Response;
  try {
    res = await fetch(`${c.url}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${c.agent}:${c.key}`).toString("base64")}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (error) {
    throw new AmbError(`AMB ${path.split("?")[0]} unreachable: ${error instanceof Error ? error.name : "error"}`);
  }
  const json = (await res.json().catch(() => null)) as { code?: number; data?: unknown; reqId?: unknown } | null;
  // Only the status codes and the request id (AMB support asks for it) go into the error: the body of
  // a 401 contains the API key.
  if (!res.ok || !json || json.code !== 0) {
    const id = typeof json?.reqId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(json.reqId) && !json.reqId.includes(c.key) ? `, reqId ${json.reqId}` : "";
    throw new AmbError(`AMB ${path.split("?")[0]} failed: HTTP ${res.status}, code ${json?.code ?? "-"}${id}`);
  }
  return json.data as T;
}

/** Product ids this agent may offer. */
export async function ambProducts(): Promise<string[]> {
  const data = await call<unknown>("GET", "/seamless/products");
  return Array.isArray(data) ? data.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_]{1,40}$/.test(x)) : [];
}

export interface AmbGame {
  code: string;
  name?: string;
  category?: string;
  type?: string;
  img?: string;
  rank?: number;
  locale?: Record<string, string>;
}

/** The games of one product. The docs show the list under data.games; a bare array is accepted too. */
export async function ambGames(productId: string): Promise<AmbGame[]> {
  const data = await call<{ games?: unknown } | unknown[]>("GET", `/seamless/games?productId=${encodeURIComponent(productId)}`);
  const list = Array.isArray(data) ? data : Array.isArray((data as { games?: unknown })?.games) ? ((data as { games: unknown[] }).games ?? []) : [];
  return list.filter((g): g is AmbGame => !!g && typeof (g as AmbGame).code === "string" && (g as AmbGame).code.length <= 120);
}

/** A game URL for a member (the aggregator opens the member on first login). */
export async function ambLogin(input: {
  username: string;
  productId: string;
  gameCode: string;
  isMobileLogin: boolean;
  sessionToken: string;
  language: string;
  callbackUrl?: string;
}): Promise<string> {
  const data = await call<{ url?: unknown }>("POST", "/seamless/logIn", { ...input, currency: env().currency, betLimit: [] });
  const url = typeof data?.url === "string" ? data.url : "";
  if (!/^https:\/\//.test(url)) throw new AmbError("AMB login returned no game URL");
  return url;
}

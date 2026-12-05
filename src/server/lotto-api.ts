import "server-only";
import { parseApiDay, type ApiEntry } from "@/domain/lotto-api";

const BASE = "https://api.expalert.cc";
const TIMEOUT_MS = 10_000;

export const lottoApiConfigured = () => Boolean(process.env.EXPALERT_API_KEY?.trim());

export async function fetchApiDay(
  date: string,
  fetcher: typeof fetch = fetch,
): Promise<{ ok: true; entries: ApiEntry[]; raw: Map<string, string> } | { ok: false; error: string }> {
  const key = process.env.EXPALERT_API_KEY?.trim();
  if (!key) return { ok: false, error: "no key" };
  let body: unknown;
  try {
    const res = await fetcher(`${BASE}/data/result?date=${date}&timezone=Asia%2FBangkok`, {
      headers: { "x-api-key": key },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    body = await res.json();
  } catch {
    // The thrown text is not passed on: it may repeat the request.
    return { ok: false, error: "unreachable" };
  }
  const entries = parseApiDay(body);
  if (!entries) return { ok: false, error: "unreadable answer" };
  const raw = new Map((body as { data: { en?: string }[] }).data.map((e) => [String(e?.en), JSON.stringify(e)]));
  return { ok: true, entries, raw };
}

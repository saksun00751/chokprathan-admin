import { afterEach, describe, expect, test, vi } from "vitest";
import { fetchApiDay } from "./lotto-api";

const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe("calling the result API", () => {
  afterEach(() => vi.unstubAllEnvs());

  test("does nothing without a key", async () => {
    vi.stubEnv("EXPALERT_API_KEY", "");
    expect(await fetchApiDay("2026-12-04", answer(200, {}))).toEqual({ ok: false, error: "no key" });
  });

  test("returns the entries with their raw text", async () => {
    vi.stubEnv("EXPALERT_API_KEY", "k");
    const r = await fetchApiDay("2026-12-04", answer(200, { status: true, data: [{ en: "a", result: null }] }));
    expect(r.ok && r.entries.map((e) => e.slug)).toEqual(["a"]);
    expect(r.ok && r.raw.get("a")).toBe('{"en":"a","result":null}');
  });

  test("names the failure without the key", async () => {
    vi.stubEnv("EXPALERT_API_KEY", "secret-key");
    expect(await fetchApiDay("2026-12-04", answer(401, {}))).toEqual({ ok: false, error: "HTTP 401" });
    const down = (async () => Promise.reject(new Error("secret-key refused"))) as typeof fetch;
    expect(await fetchApiDay("2026-12-04", down)).toEqual({ ok: false, error: "unreachable" });
  });
});

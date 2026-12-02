import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ambCallbackUrl, ambGames, ambLogin, ambProducts, ambReady, ambStatus } from "./amb";

const KEY = "secret-key-123";
const fetch = vi.fn();
const ok = (data: unknown) => Response.json({ code: 0, data });

describe("AMB client", () => {
  beforeEach(() => {
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("AMB_API_URL", "https://amb.test/");
    vi.stubEnv("AMB_AGENT", "agent");
    vi.stubEnv("AMB_API_KEY", KEY);
    vi.stubEnv("AMB_USER_PREFIX", "");
    vi.stubEnv("AMB_CURRENCY", "thb");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  test("is ready only with URL, agent and key, and reports no secrets", () => {
    expect(ambStatus()).toEqual({ ready: true, host: "amb.test", prefix: "cp", currency: "THB" });
    vi.stubEnv("AMB_API_KEY", "");
    expect(ambReady()).toBe(false);
  });

  test("signs in with basic auth and keeps only well formed product ids", async () => {
    fetch.mockResolvedValue(ok(["PGSOFT", "bad id", 5]));
    expect(await ambProducts()).toEqual(["PGSOFT"]);
    expect(fetch.mock.calls[0][0]).toBe("https://amb.test/seamless/products");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe(`Basic ${Buffer.from(`agent:${KEY}`).toString("base64")}`);
  });

  test("reads games from data.games", async () => {
    fetch.mockResolvedValue(ok({ games: [{ code: "g1" }, { name: "no code" }] }));
    expect(await ambGames("PGSOFT")).toEqual([{ code: "g1" }]);
  });

  test("never puts the key or the answer in an error", async () => {
    fetch.mockResolvedValue(Response.json({ code: 401, message: `Invalid API key: ${KEY}` }, { status: 401 }));
    const error = await ambGames("PGSOFT").catch((e: Error) => e);
    expect(String(error)).toContain("HTTP 401");
    expect(String(error)).not.toContain(KEY);
    expect(String(error)).not.toContain("Invalid");
  });

  test("keeps the aggregator's request id for support, and only a well formed one", async () => {
    fetch.mockResolvedValueOnce(Response.json({ reqId: "bcf4a1d9-2374-460d", code: 401, message: KEY }, { status: 401 }));
    expect(String(await ambGames("PGSOFT").catch((e: Error) => e))).toContain("reqId bcf4a1d9-2374-460d");
    fetch.mockResolvedValueOnce(Response.json({ reqId: `x ${KEY}`, code: 401 }, { status: 401 }));
    expect(String(await ambGames("PGSOFT").catch((e: Error) => e))).not.toContain("reqId");
    fetch.mockResolvedValueOnce(Response.json({ reqId: KEY, code: 401 }, { status: 401 }));
    expect(String(await ambGames("PGSOFT").catch((e: Error) => e))).not.toContain(KEY);
  });

  test("gives the callback URL of the member site", () => {
    expect(ambCallbackUrl("https://example.com/")).toBe("https://example.com/api/amb");
    expect([ambCallbackUrl(""), ambCallbackUrl(undefined), ambCallbackUrl("not a url"), ambCallbackUrl("ftp://x")]).toEqual([null, null, null, null]);
  });

  test("accepts only an https game URL", async () => {
    const input = { username: "cp000001", productId: "PGSOFT", gameCode: "g", isMobileLogin: false, sessionToken: "t", language: "th" };
    fetch.mockResolvedValueOnce(ok({ url: "https://game.test/x" })).mockResolvedValueOnce(ok({ url: "http://game.test/x" }));
    expect(await ambLogin(input)).toBe("https://game.test/x");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ username: "cp000001", currency: "THB", betLimit: [] });
    await expect(ambLogin(input)).rejects.toThrow("no game URL");
  });
});

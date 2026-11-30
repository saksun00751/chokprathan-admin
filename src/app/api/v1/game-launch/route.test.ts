import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const launch = vi.fn();
const ip = { value: "10.0.0.5" as string | null };
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/request", () => ({ clientInfo: async () => ({ ip: ip.value, userAgent: null }) }));
vi.mock("@/server/services/game-launch", () => ({ launchForMember: (r: unknown) => launch(r) }));
const { POST } = await import("./route");

const KEY = "L".repeat(32);
const body = { userId: 7, productId: "PGSOFT", gameCode: "g1", mobile: false, language: "th" };
const call = (payload: string = JSON.stringify(body), key = KEY) =>
  POST(new Request("http://x/api/v1/game-launch", { method: "POST", headers: { authorization: `Bearer ${key}` }, body: payload }));

describe("POST /api/v1/game-launch", () => {
  const logs: unknown[] = [];
  beforeEach(() => {
    ip.value = "10.0.0.5";
    launch.mockReset().mockResolvedValue({ ok: true, url: "https://game.test/secret-token" });
    for (const [k, v] of Object.entries({ MEMBER_LAUNCH_KEY: KEY, MEMBER_API_IPS: "10.0.0.5", AMB_API_URL: "https://amb.test", AMB_AGENT: "a", AMB_API_KEY: "k" }))
      vi.stubEnv(k, v);
    logs.length = 0;
    for (const m of ["info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  test("returns the game URL, uncached, and logs neither it nor the key", async () => {
    const r = await call();
    expect([r.status, r.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await r.json()).toEqual({ url: "https://game.test/secret-token" });
    expect(launch).toHaveBeenCalledWith(body);
    expect(JSON.stringify(logs)).toContain("PGSOFT");
    expect(JSON.stringify(logs)).not.toMatch(/secret-token|LLLL/);
  });

  test("refuses a wrong key, an unlisted address, and when off, without launching", async () => {
    expect((await call(undefined, "x".repeat(32))).status).toBe(401);
    ip.value = "10.9.9.9";
    expect((await call()).status).toBe(403);
    vi.stubEnv("MEMBER_API_IPS", "");
    expect((await call()).status).toBe(404);
    expect(launch).not.toHaveBeenCalled();
  });

  test("refuses a body that is not a request, or too large", async () => {
    expect((await call("nope")).status).toBe(400);
    expect((await call(JSON.stringify({ ...body, pad: "x".repeat(3000) }))).status).toBe(400);
    expect(launch).not.toHaveBeenCalled();
  });

  test.each([["notFound", 409], ["blocked", 409], ["tooFast", 429], ["failed", 502]])("answers %s as %i", async (error, status) => {
    launch.mockResolvedValue({ ok: false, error });
    const r = await call();
    expect([r.status, await r.json()]).toEqual([status, { error }]);
  });

  test("answers failed when something breaks", async () => {
    launch.mockRejectedValue(new Error("db down"));
    expect((await call()).status).toBe(502);
  });
});

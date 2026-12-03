import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const list = vi.fn();
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/server/services/game-products", () => ({ listGameProducts: () => list() }));
const { GET } = await import("./route");

const KEY = "k".repeat(32);
const call = (authorization?: string) => GET(new Request("http://x/api/v1/game-providers", { headers: authorization ? { authorization } : {} }));
const row = { product_id: "PGSOFT", name: "PG Soft", grp: "slot", sort: 0, enabled: 1, available: 1, games: 1, synced_at: 1, logo: null, icon: null };

describe("GET /api/v1/game-providers", () => {
  beforeEach(() => {
    process.env.MEMBER_API_KEY = KEY;
    list.mockResolvedValue({ rows: [row], logos: true });
  });
  afterEach(() => {
    delete process.env.MEMBER_API_KEY;
    vi.restoreAllMocks();
  });

  test("answers the key holder, never to be cached", async () => {
    const r = await call(`Bearer ${KEY}`);
    expect([r.status, r.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await r.json()).toEqual({ providers: [{ id: "PGSOFT", name: "PG Soft", group: "slot", sort: 0, enabled: true, available: true, logo: null, icon: null }] });
  });

  test("refuses others without reading anything", async () => {
    list.mockClear();
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
    delete process.env.MEMBER_API_KEY;
    expect((await call(`Bearer ${KEY}`)).status).toBe(404);
    expect(list).not.toHaveBeenCalled();
  });

  test("says unavailable without game tables or a database", async () => {
    list.mockResolvedValueOnce(null);
    expect((await call(`Bearer ${KEY}`)).status).toBe(503);
    vi.spyOn(console, "error").mockImplementation(() => {});
    list.mockRejectedValueOnce(new Error("down"));
    expect((await call(`Bearer ${KEY}`)).status).toBe(503);
  });
});

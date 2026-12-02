import { beforeEach, describe, expect, test, vi } from "vitest";
import { q, q1, run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { syncCatalog, syncDue } from "./game-sync";

const amb = vi.hoisted(() => ({ products: vi.fn(), games: vi.fn() }));
vi.mock("@/server/amb", async (original) => ({
  ...(await original<typeof import("@/server/amb")>()),
  ambProducts: amb.products,
  ambGames: amb.games,
}));

const day = 86_400_000;
const hour = 3_600_000;

test("a sync is due without a successful one in 24 hours", () => {
  expect([syncDue(null, day), syncDue(1, day), syncDue(1, day + 1)]).toEqual([true, false, true]);
});

test("after an attempt that brought no games, the next one waits an hour", () => {
  expect([syncDue(null, hour, 1), syncDue(null, hour + 1, 1), syncDue(1, day + 1, day)]).toEqual([false, true, false]);
});

// Needs a disposable database that already holds the member app's tables (through migration 18).
describe.skipIf(!hasTestDb)("catalog sync on MariaDB", () => {
  beforeEach(async () => {
    await resetDb();
    await run("DELETE FROM game_catalog");
    await run("DELETE FROM game_products");
    amb.products.mockResolvedValue(["PGSOFT", "JILI"]);
    amb.games.mockImplementation(async (id: string) => [{ code: `${id}-1`, name: "Game", type: "SLOT" }]);
  });

  test("keeps staff's switch and logo, and marks what is no longer offered", async () => {
    await syncCatalog(1_000);
    await run("UPDATE game_products SET enabled = 0, logo = 'game-a.webp' WHERE product_id = 'PGSOFT'");
    amb.products.mockResolvedValue(["PGSOFT"]);
    await syncCatalog(2_000);
    expect(await q("SELECT product_id, enabled, available, logo, games FROM game_products ORDER BY product_id")).toMatchObject([
      { product_id: "JILI", available: 0 },
      { product_id: "PGSOFT", enabled: 0, available: 1, logo: "game-a.webp", games: 1 },
    ]);
  });

  test("marks a product synced only when its games arrived", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    amb.games.mockImplementation(async (id: string) => {
      if (id === "JILI") throw new Error("401");
      return [{ code: "g" }];
    });
    expect(await syncCatalog(5_000)).toEqual({ products: 2, games: 1, failed: ["JILI"] });
    expect((await q1<{ synced_at: number | null }>("SELECT synced_at FROM game_products WHERE product_id = 'JILI'"))!.synced_at).toBeNull();
  });

  test("changes nothing when the aggregator lists no products", async () => {
    await syncCatalog(1_000);
    amb.products.mockResolvedValue([]);
    await expect(syncCatalog(2_000)).rejects.toThrow("no products");
    expect(await q("SELECT product_id FROM game_products WHERE available = 1")).toHaveLength(2);
  });
});

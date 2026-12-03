import { beforeEach, describe, expect, test } from "vitest";
import { run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { findGamePicture, listGameProducts, setProductsEnabled, writeGamePicture } from "./game-products";

// Needs a disposable database that already holds the member app's tables (through migration 20).
const ID = "TESTLOGO";

describe.skipIf(!hasTestDb)("game provider logos on MariaDB", () => {
  beforeEach(async () => {
    await resetDb();
    await run("DELETE FROM game_products WHERE product_id = ?", ID);
    await run("INSERT INTO game_products (product_id, name, grp) VALUES (?, 'Test', 'slot')", ID);
  });

  test.each(["logo", "icon"] as const)("sets, lists and removes a provider's %s", async (picture) => {
    expect(await findGamePicture(ID, picture)).toEqual({ status: "ok", file: null });
    await writeGamePicture(ID, picture, "abc.webp");
    expect(await findGamePicture(ID, picture)).toEqual({ status: "ok", file: "abc.webp" });
    const listed = await listGameProducts();
    expect([listed?.logos, listed?.icons]).toEqual([true, true]);
    expect(listed?.rows.find((r) => r.product_id === ID)?.[picture]).toBe("abc.webp");
    await writeGamePicture(ID, picture, null);
    expect(await findGamePicture(ID, picture)).toEqual({ status: "ok", file: null });
  });

  test("switches many providers, changing only those that need it", async () => {
    expect(await setProductsEnabled([ID, "NOPE"], true)).toEqual([]);
    expect(await setProductsEnabled([ID], false)).toEqual([ID]);
    await run("UPDATE game_products SET available = 0 WHERE product_id = ?", ID);
    expect(await setProductsEnabled([ID], true)).toEqual([]);
  });

  test("does not know a provider that is not there", async () => {
    expect(await findGamePicture("NOPE", "logo")).toEqual({ status: "notFound" });
  });
});

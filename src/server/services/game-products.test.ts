import { beforeEach, describe, expect, test } from "vitest";
import { run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { findGameLogo, listGameProducts, setProductsEnabled, writeGameLogo } from "./game-products";

// Needs a disposable database that already holds the member app's tables (through migration 18).
const ID = "TESTLOGO";

describe.skipIf(!hasTestDb)("game provider logos on MariaDB", () => {
  beforeEach(async () => {
    await resetDb();
    await run("DELETE FROM game_products WHERE product_id = ?", ID);
    await run("INSERT INTO game_products (product_id, name, grp) VALUES (?, 'Test', 'slot')", ID);
  });

  test("sets, lists and removes a provider's logo", async () => {
    expect(await findGameLogo(ID)).toEqual({ status: "ok", logo: null });
    await writeGameLogo(ID, "game-abc.webp");
    expect(await findGameLogo(ID)).toEqual({ status: "ok", logo: "game-abc.webp" });
    const listed = await listGameProducts();
    expect(listed?.logos).toBe(true);
    expect(listed?.rows.find((r) => r.product_id === ID)?.logo).toBe("game-abc.webp");
    await writeGameLogo(ID, null);
    expect(await findGameLogo(ID)).toEqual({ status: "ok", logo: null });
  });

  test("switches many providers, changing only those that need it", async () => {
    expect(await setProductsEnabled([ID, "NOPE"], true)).toEqual([]);
    expect(await setProductsEnabled([ID], false)).toEqual([ID]);
    await run("UPDATE game_products SET available = 0 WHERE product_id = ?", ID);
    expect(await setProductsEnabled([ID], true)).toEqual([]);
  });

  test("does not know a provider that is not there", async () => {
    expect(await findGameLogo("NOPE")).toEqual({ status: "notFound" });
  });
});

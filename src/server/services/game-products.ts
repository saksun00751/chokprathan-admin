import "server-only";
import { q, q1, run, tolerateMissingColumn, tolerateMissingTable, tx } from "@/server/db";

/**
 * Game providers as the back office sees them. The member app owns the table and syncs it; staff
 * only switch providers on and off and set their logos. `logo` arrives with member migration 18.
 */

export interface GameProductRow {
  product_id: string;
  name: string;
  grp: string;
  sort: number;
  enabled: number;
  available: number;
  games: number;
  synced_at: number | null;
  logo: string | null;
}

const select = (logo: "logo" | "NULL AS logo") =>
  q<GameProductRow>(`SELECT product_id, name, grp, sort, enabled, available, games, synced_at, ${logo} FROM game_products ORDER BY grp, sort, name`);

/** null: no game tables yet. `logos: false`: the logo column is not there yet. */
export function listGameProducts(): Promise<{ rows: GameProductRow[]; logos: boolean } | null> {
  return tolerateMissingTable(async () => {
    const rows = await tolerateMissingColumn(() => select("logo"), null);
    return rows ? { rows, logos: true } : { rows: await select("NULL AS logo"), logos: false };
  }, null);
}

type Found = { status: "ok"; logo: string | null } | { status: "notFound" } | { status: "notReady" };

export function findGameLogo(productId: string): Promise<Found> {
  const notReady: Found = { status: "notReady" };
  return tolerateMissingTable(
    () =>
      tolerateMissingColumn<Found>(async () => {
        const row = await q1<{ logo: string | null }>("SELECT logo FROM game_products WHERE product_id = ?", productId);
        return row ? { status: "ok", logo: row.logo } : { status: "notFound" };
      }, notReady),
    notReady,
  );
}

export async function writeGameLogo(productId: string, logo: string | null) {
  await run("UPDATE game_products SET logo = ? WHERE product_id = ?", logo, productId);
}

/** Switch many providers at once. Only offered ones that are not already so; returns their ids. */
export function setProductsEnabled(ids: string[], enabled: boolean): Promise<string[]> {
  const to = enabled ? 1 : 0;
  const marks = (n: number) => Array(n).fill("?").join(", ");
  return tx(async () => {
    const rows = await q<{ product_id: string }>(
      `SELECT product_id FROM game_products WHERE available = 1 AND enabled <> ? AND product_id IN (${marks(ids.length)}) FOR UPDATE`,
      to,
      ...ids,
    );
    const changed = rows.map((r) => r.product_id);
    if (changed.length) await run(`UPDATE game_products SET enabled = ? WHERE product_id IN (${marks(changed.length)})`, to, ...changed);
    return changed;
  });
}

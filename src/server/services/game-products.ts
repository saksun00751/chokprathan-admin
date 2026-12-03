import "server-only";
import { q, q1, run, tolerateMissingColumn, tolerateMissingTable, tx } from "@/server/db";

/**
 * Game providers as the back office sees them. The member app owns the table and syncs it; staff
 * only switch providers on and off and set their pictures. `logo` arrives with member migration 18,
 * `icon` with migration 20.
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
  icon: string | null;
}

export type GamePicture = "logo" | "icon";

const select = (pictures: "logo, icon" | "logo, NULL AS icon" | "NULL AS logo, NULL AS icon") =>
  q<GameProductRow>(`SELECT product_id, name, grp, sort, enabled, available, games, synced_at, ${pictures} FROM game_products ORDER BY grp, sort, name`);

/** null: no game tables yet. `logos` / `icons` false: that column is not there yet. */
export function listGameProducts(): Promise<{ rows: GameProductRow[]; logos: boolean; icons: boolean } | null> {
  return tolerateMissingTable(async () => {
    const both = await tolerateMissingColumn(() => select("logo, icon"), null);
    if (both) return { rows: both, logos: true, icons: true };
    const logos = await tolerateMissingColumn(() => select("logo, NULL AS icon"), null);
    if (logos) return { rows: logos, logos: true, icons: false };
    return { rows: await select("NULL AS logo, NULL AS icon"), logos: false, icons: false };
  }, null);
}

type Found = { status: "ok"; file: string | null } | { status: "notFound" } | { status: "notReady" };

/** `picture` is one of two column names, never anything a request sent. */
export function findGamePicture(productId: string, picture: GamePicture): Promise<Found> {
  const notReady: Found = { status: "notReady" };
  const column = picture === "icon" ? "icon" : "logo";
  return tolerateMissingTable(
    () =>
      tolerateMissingColumn<Found>(async () => {
        const row = await q1<{ file: string | null }>(`SELECT ${column} AS file FROM game_products WHERE product_id = ?`, productId);
        return row ? { status: "ok", file: row.file } : { status: "notFound" };
      }, notReady),
    notReady,
  );
}

export async function writeGamePicture(productId: string, picture: GamePicture, file: string | null) {
  await run(`UPDATE game_products SET ${picture === "icon" ? "icon" : "logo"} = ? WHERE product_id = ?`, file, productId);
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

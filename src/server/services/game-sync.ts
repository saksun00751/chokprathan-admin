import "server-only";
import { groupOf, productName } from "@/domain/game-products";
import { AmbError, ambGames, ambProducts, ambReady, type AmbGame } from "@/server/amb";
import { invalidate } from "@/server/cache";
import { insertMany, json, q1, run, tolerateMissingTable, tx, withLock } from "@/server/db";

/** The game catalog, pulled from the aggregator into the tables the member site reads. */

const nameOf = (g: AmbGame) => (g.name || g.locale?.en || g.locale?.EN || g.locale?.th || g.locale?.TH || g.code).slice(0, 160);
const namesOf = (g: AmbGame) => {
  const l = g.locale ?? {};
  const pick = (k: string) => (typeof l[k] === "string" ? l[k] : typeof l[k.toUpperCase()] === "string" ? l[k.toUpperCase()] : undefined);
  const out = { th: pick("th"), en: pick("en"), cn: pick("cn") };
  return out.th || out.en || out.cn ? json.str(out) : null;
};

/** The system_status row holding when the catalog was last asked for. */
const ATTEMPT = "games_sync";

/** Replace one product's games with what the aggregator lists now. */
async function storeGames(productId: string, games: AmbGame[], now: number) {
  const group = groupOf(productId, games[0]?.type ?? games[0]?.category);
  await tx(async () => {
    await run("DELETE FROM game_catalog WHERE product_id = ?", productId);
    const seen = new Set<string>();
    const rows = games
      .filter((g) => !seen.has(g.code) && seen.add(g.code))
      .map((g, i) => [
        productId,
        g.code,
        nameOf(g),
        namesOf(g),
        (g.type ?? g.category ?? "").slice(0, 30) || null,
        typeof g.img === "string" && /^https:\/\//.test(g.img) ? g.img.slice(0, 500) : null,
        Number.isInteger(g.rank) ? g.rank! : i + 1,
      ]);
    if (rows.length) await insertMany("game_catalog", ["product_id", "code", "name", "names", "type", "img", "rank_no"], rows);
    // synced_at means "its games arrived": a failed product stays unsynced.
    await run("UPDATE game_products SET games = ?, grp = ?, synced_at = ? WHERE product_id = ?", rows.length, group, now, productId);
  });
}

export interface SyncResult {
  products: number;
  games: number;
  failed: string[];
}

/** Pull the products and games this agent may offer. Products staff switched off stay off. */
export async function syncCatalog(now = Date.now()): Promise<SyncResult> {
  // Written before calling out, so a sync that fails is also remembered (and by every instance).
  await run(
    "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, '', ?) ON DUPLICATE KEY UPDATE updated_at = VALUES(updated_at)",
    ATTEMPT,
    now,
  );
  const ids = await ambProducts();
  // An empty list would switch every product off: treat it as a failed answer.
  if (ids.length === 0) throw new AmbError("AMB returned no products");
  for (const id of ids) {
    await run(
      `INSERT INTO game_products (product_id, name, grp, available) VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE name = VALUES(name), available = 1`,
      id,
      productName(id),
      groupOf(id),
    );
  }
  await run(`UPDATE game_products SET available = 0 WHERE product_id NOT IN (${ids.map(() => "?").join(", ")})`, ...ids);
  const failed: string[] = [];
  let games = 0;
  for (let i = 0; i < ids.length; i += 4) {
    await Promise.all(
      ids.slice(i, i + 4).map(async (id) => {
        try {
          const list = await ambGames(id);
          await storeGames(id, list, now);
          games += list.length;
        } catch (error) {
          failed.push(id);
          console.error("[games] catalog sync failed for", id, error instanceof Error ? error.message : error);
        }
      }),
    );
  }
  invalidate("games:");
  return { products: ids.length, games, failed };
}

/** One sync at a time across every instance (the member app used this lock name before). */
export const runSync = (now = Date.now()) => withLock("chokprathan:games-sync", () => syncCatalog(now));

const EVERY = 24 * 60 * 60_000;
/** While no sync succeeds, the scheduler leaves this long between attempts (the button is not held back). */
const RETRY_EVERY = 60 * 60_000;
const CHECK_EVERY = 10 * 60_000;
export const syncDue = (last: number | null, now: number, tried: number | null = null) =>
  (last === null || now - last >= EVERY) && (tried === null || now - tried >= RETRY_EVERY);

const state = ((globalThis as unknown as { __chokprathanGameSync?: { checked: number } }).__chokprathanGameSync ??= { checked: 0 });

/** The scheduler's daily refresh. Never throws, and is not awaited by the tick. */
export async function syncIfDue(now = Date.now()) {
  if (!ambReady() || now - state.checked < CHECK_EVERY) return;
  state.checked = now;
  try {
    const row = await tolerateMissingTable(() => q1<{ t: number | null }>("SELECT MAX(synced_at) AS t FROM game_products"), null);
    if (row === null) return;
    const attempt = await q1<{ updated_at: number }>("SELECT updated_at FROM system_status WHERE name = ?", ATTEMPT);
    if (!syncDue(row?.t ? Number(row.t) : null, now, attempt ? Number(attempt.updated_at) : null)) return;
    await runSync(now);
  } catch (error) {
    console.error("[scheduler] game catalog sync failed:", error instanceof Error ? error.message : error);
  }
}

import "server-only";
import { randomUUID } from "node:crypto";
import { ambUsername } from "@/domain/game-products";
import { ambLogin, ambPrefix } from "@/server/amb";
import { q1 } from "@/server/db";
import type { LaunchFailure, LaunchRequest } from "@/server/launch-api";
import { isBlocked, memberIdentity } from "./blocklist";
import { limitShared } from "./ratelimit";

/** The aggregator's languages; Lao and Khmer fall back to English. */
const LANGUAGE: Record<LaunchRequest["language"], string> = { th: "th", en: "en", my: "my", lo: "en", km: "en" };

/** A game URL for a member. Checked again here: the member site's word is not enough. */
export async function launchForMember(r: LaunchRequest): Promise<{ ok: true; url: string } | { ok: false; error: LaunchFailure }> {
  if (!(await limitShared(`game-launch:${r.userId}`, 12, 60_000)).ok || !(await limitShared("game-launch:all", 600, 60_000)).ok)
    return { ok: false, error: "tooFast" };
  const [product, game, user] = await Promise.all([
    q1<{ enabled: number; available: number }>("SELECT enabled, available FROM game_products WHERE product_id = ?", r.productId),
    q1<{ code: string }>("SELECT code FROM game_catalog WHERE product_id = ? AND code = ?", r.productId, r.gameCode),
    q1<{ status: string }>("SELECT status FROM users WHERE id = ? AND role = 'member'", r.userId),
  ]);
  if (!product || product.enabled !== 1 || product.available !== 1 || !game) return { ok: false, error: "notFound" };
  const who = user?.status === "active" ? await memberIdentity(r.userId) : null;
  if (!who || (await isBlocked(who))) return { ok: false, error: "blocked" };
  const site = (process.env.MEMBER_SITE_URL ?? "").trim().replace(/\/+$/, "");
  try {
    const url = await ambLogin({
      username: ambUsername(ambPrefix(), r.userId),
      productId: r.productId,
      gameCode: r.gameCode,
      isMobileLogin: r.mobile,
      sessionToken: randomUUID(),
      language: LANGUAGE[r.language],
      callbackUrl: site ? `${site}/games` : undefined,
    });
    return { ok: true, url };
  } catch (error) {
    console.error("[games] launch failed:", r.productId, error instanceof Error ? error.message : error);
    return { ok: false, error: "failed" };
  }
}

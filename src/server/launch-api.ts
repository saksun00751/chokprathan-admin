import "server-only";
import { isProductId } from "@/domain/game-admin";
import { LOCALES, type Locale } from "@/i18n/config";
import { sameKey } from "@/server/member-api";

/** Who may ask for a game URL, and what they may ask. A game URL plays with a member's money. */

const MIN_KEY = 32;
/** An IPv4 caller may arrive as ::ffff:1.2.3.4. */
const plain = (ip: string) => ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, "");

export function launchAccess(
  env: { launchKey?: string; readKey?: string; ips?: string; ambReady: boolean },
  authorization: string | null,
  ip: string | null,
): "off" | "forbidden" | "denied" | "ok" {
  const key = env.launchKey?.trim() ?? "";
  const allowed = (env.ips ?? "").split(",").map(plain).filter(Boolean);
  // A key of its own: the one that only reads provider names must never open games.
  if (!env.ambReady || key.length < MIN_KEY || key === env.readKey?.trim() || allowed.length === 0) return "off";
  if (!ip || !allowed.includes(plain(ip))) return "forbidden";
  const given = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  return sameKey(given, key) ? "ok" : "denied";
}

export interface LaunchRequest {
  userId: number;
  productId: string;
  gameCode: string;
  mobile: boolean;
  language: Locale;
}

export function parseLaunch(body: unknown): LaunchRequest | null {
  if (typeof body !== "object" || body === null) return null;
  const { userId, productId, gameCode, mobile, language } = body as Record<string, unknown>;
  if (!Number.isInteger(userId) || (userId as number) <= 0) return null;
  if (!isProductId(productId)) return null;
  if (typeof gameCode !== "string" || gameCode.length < 1 || gameCode.length > 120) return null;
  if (typeof mobile !== "boolean" || !(LOCALES as readonly unknown[]).includes(language)) return null;
  return { userId: userId as number, productId, gameCode, mobile, language: language as Locale };
}

export type LaunchFailure = "notFound" | "blocked" | "tooFast" | "failed";
export const LAUNCH_STATUS: Record<LaunchFailure, number> = { notFound: 409, blocked: 409, tooFast: 429, failed: 502 };

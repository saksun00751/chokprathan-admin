import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { GameProductRow } from "@/server/services/game-products";

/** What the member site may ask the back office for, and who may ask. */

const MIN_KEY = 32;
const digest = (v: string) => createHash("sha256").update(v).digest();

/** Digests are equal in length, so the comparison takes the same time whatever was sent. */
export const sameKey = (given: string, key: string) => timingSafeEqual(digest(given), digest(key));

/** "off" without a usable MEMBER_API_KEY: the API then does not exist. */
export function memberApiAccess(configured: string | undefined, authorization: string | null): "off" | "denied" | "ok" {
  const key = configured?.trim() ?? "";
  if (key.length < MIN_KEY) return "off";
  const given = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  return sameKey(given, key) ? "ok" : "denied";
}

export interface ProviderPayload {
  id: string;
  name: string;
  group: string;
  sort: number;
  enabled: boolean;
  available: boolean;
  logo: string | null;
  icon: string | null;
}

export const providerPayload = (rows: GameProductRow[]): ProviderPayload[] =>
  rows
    .map((r) => ({
      id: r.product_id,
      name: r.name,
      group: r.grp,
      sort: Number(r.sort),
      enabled: r.enabled === 1,
      available: r.available === 1,
      logo: r.logo,
      icon: r.icon,
    }))
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

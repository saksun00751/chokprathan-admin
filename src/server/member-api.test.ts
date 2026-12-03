import { describe, expect, test } from "vitest";
import { memberApiAccess, providerPayload } from "./member-api";

const KEY = "k".repeat(32);

describe("memberApiAccess", () => {
  test("is off without a key of at least 32 characters", () => {
    expect([undefined, "", "k".repeat(31)].map((k) => memberApiAccess(k, `Bearer ${k}`))).toEqual(["off", "off", "off"]);
  });
  test("lets in only the exact bearer key", () => {
    expect(memberApiAccess(KEY, `Bearer ${KEY}`)).toBe("ok");
    expect([null, "", KEY, `Basic ${KEY}`, `Bearer ${KEY}x`, `Bearer ${"j".repeat(32)}`].map((h) => memberApiAccess(KEY, h))).toEqual(Array(6).fill("denied"));
  });
});

test("providerPayload sends every provider by sort then name, with flags as booleans", () => {
  const row = (product_id: string, name: string, sort: number, over = {}) => ({
    product_id, name, sort, grp: "slot", enabled: 1, available: 1, games: 3, synced_at: 1, logo: null, icon: null, ...over,
  });
  expect(providerPayload([row("B", "Beta", 0, { enabled: 0 }), row("Z", "Zed", -1, { logo: "game-1.webp", icon: "icon-z-0a1b2c3d.webp" }), row("A", "Alpha", 0, { available: 0 })])).toEqual([
    { id: "Z", name: "Zed", group: "slot", sort: -1, enabled: true, available: true, logo: "game-1.webp", icon: "icon-z-0a1b2c3d.webp" },
    { id: "A", name: "Alpha", group: "slot", sort: 0, enabled: true, available: false, logo: null, icon: null },
    { id: "B", name: "Beta", group: "slot", sort: 0, enabled: false, available: true, logo: null, icon: null },
  ]);
});

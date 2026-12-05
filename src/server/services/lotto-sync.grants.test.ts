// A server whose migration or grants are not in place yet: the result pages must keep working.
import { describe, expect, test, vi } from "vitest";

const db = vi.hoisted(() => ({ errno: 0 }));
vi.mock("@/server/db", () => {
  const fail = async () => Promise.reject(Object.assign(new Error("refused"), { errno: db.errno }));
  return { q: fail, q1: fail, run: fail, withLock: vi.fn() };
});
vi.mock("./audit", () => ({ audit: vi.fn() }));
vi.mock("./lottos", () => ({ getLotto: vi.fn() }));

import { apiReady, changedResulted, fetchedFor, getSyncStatus, listLinks, saveLink } from "./lotto-sync";

describe("reading the result API tables", () => {
  test.each([
    ["the tables are not migrated yet", 1146],
    ["the grants are not run yet", 1142],
  ])("answers as empty when %s", async (_, errno) => {
    db.errno = errno;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchedFor([1])).toEqual([]);
    expect(await getSyncStatus()).toBeNull();
    expect(await changedResulted(0)).toEqual([]);
    expect(await listLinks()).toEqual([]);
  });

  test.each([
    ["the tables are not migrated yet", 1146],
    ["the grants are not run yet", 1142],
  ])("says it is not ready, for the buttons that need the tables, when %s", async (_, errno) => {
    db.errno = errno;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await apiReady()).toBe(false);
    expect(await saveLink(1, { slug: "a", dayOffset: 0, enabled: true }, 1)).toEqual({ ok: false, reason: "notReady" });
  });

  test("passes any other failure on", async () => {
    db.errno = 2013;
    await expect(fetchedFor([1])).rejects.toThrow("refused");
  });
});

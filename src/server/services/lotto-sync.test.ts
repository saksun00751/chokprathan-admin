import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { invalidate } from "@/server/cache";
import { q, q1, run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { setSetting } from "./settings";
import { changedResulted, fetchedFor, getSyncStatus, heldRounds, publishFetched, saveLink, syncResults, toFetched } from "./lotto-sync";

const STAFF = 1;
const now = bkkMs(2026, 12, 4, 18, 0);

describe.skipIf(!hasTestDb)("fetching results of linked lotteries", () => {
  let lotto: number;
  let round: number;
  let calls: string[];
  let answer: { number: string; under: string; date?: string };

  const fetcher = (async (url: string) => {
    const date = new URL(url).searchParams.get("date")!;
    calls.push(date);
    return new Response(JSON.stringify({ status: true, data: [{ en: "a", th: "ก", time: "17:30", result: { date, isCanceled: false, ...answer } }] }));
  }) as unknown as typeof fetch;

  const addLotto = async (slug: string, format: string) => {
    const id = (
      await run(
        `INSERT INTO lottos (slug, name, short_name, grp, format, schedule, rates, limits, risk)
         VALUES (?, ?, ?, 'foreign', ?, '{"kind":"weekly","days":[1],"close":"17:00"}', '{}', '{}', '{}')`,
        slug,
        slug,
        slug,
        format,
      )
    ).lastId;
    invalidate("lottos");
    return id;
  };
  const addRound = async (day: string, drawAt: number) =>
    (await run("INSERT INTO rounds (lotto_id, day_key, opens_at, closes_at, draw_at) VALUES (?, ?, 1, ?, ?)", lotto, day, drawAt - 60_000, drawAt)).lastId;
  const sync = (at: number, force = false) => syncResults(at, { force, fetcher });
  const link = (id = lotto) => saveLink(id, { slug: "a", dayOffset: 0, enabled: true }, STAFF, now);

  beforeEach(async () => {
    vi.stubEnv("EXPALERT_API_KEY", "k");
    await resetDb();
    for (const t of ["lotto_api_results", "lotto_api_links", "lotto_api_sync", "rounds", "lottos"]) await run(`DELETE FROM ${t}`);
    calls = [];
    answer = { number: "89025", under: "58" };
    lotto = await addLotto("t", "standard");
    round = await addRound("2026-12-04", now - 60_000);
  });
  afterEach(() => vi.unstubAllEnvs());

  test("asks nothing while no lottery is linked", async () => {
    expect(await sync(now)).toEqual({ waiting: 0, calls: 0, stored: 0 });
    expect(calls).toEqual([]);
  });

  test("keeps the fetched numbers apart from the round", async () => {
    expect(await link()).toEqual({ ok: true });
    expect(await sync(now)).toEqual({ waiting: 1, calls: 1, stored: 1 });
    expect(calls).toEqual(["2026-12-04"]);
    expect(await fetchedFor([round])).toMatchObject([{ round_id: round, number: "89025", under_digits: "58", canceled: 0, changed_at: null }]);
    expect(await q1("SELECT status, result FROM rounds WHERE id = ?", round)).toEqual({ status: "scheduled", result: null });
    expect(await q("SELECT id FROM round_results")).toEqual([]);
    expect(await getSyncStatus()).toEqual({ last_try_at: now, last_ok_at: now, last_error: null });
    expect(await sync(now + 120_000)).toEqual({ waiting: 0, calls: 0, stored: 0 });
  });

  test("waits a minute between calls", async () => {
    await link();
    await sync(now);
    await addRound("2026-12-03", now - 24 * 60 * 60_000);
    expect((await sync(now + 30_000)).calls).toBe(0);
    expect((await sync(now + 60_000)).calls).toBe(1);
  });

  test("marks a changed result without replacing what was fetched", async () => {
    await link();
    await sync(now);
    answer = { number: "11111", under: "11" };
    expect((await sync(now + 1000, true)).calls).toBe(1);
    expect(await fetchedFor([round])).toMatchObject([{ number: "89025", under_digits: "58", changed_at: now + 1000 }]);
    expect(await q1("SELECT status FROM rounds WHERE id = ?", round)).toEqual({ status: "scheduled" });
  });

  test("shows what the API says now, also after it changes back", async () => {
    await link();
    await sync(now);
    const latest = async () => toFetched((await fetchedFor([round]))[0]).latest;
    expect(await latest()).toBeNull();
    answer = { number: "89026", under: "58" };
    await sync(now + 1000, true);
    expect(await latest()).toEqual({ number: "89026", under: "58", canceled: false });
    answer = { number: "89025", under: "58" };
    await sync(now + 2000, true);
    expect(await latest()).toEqual({ number: "89025", under: "58", canceled: false });
    expect(await fetchedFor([round])).toMatchObject([{ changed_at: now + 1000 }]);
  });

  test("lists a paid round whose result the API then changed", async () => {
    await link();
    await sync(now);
    await run("UPDATE rounds SET status = 'resulted' WHERE id = ?", round);
    expect(await changedResulted(now)).toEqual([]);
    answer = { number: "11111", under: "11" };
    await sync(now + 1000, true);
    expect(await changedResulted(now + 2000)).toEqual([{ round_id: round }]);
  });

  test("ignores an entry of another date", async () => {
    await link();
    answer = { number: "89025", under: "58", date: "2026-12-01" };
    expect(await sync(now)).toEqual({ waiting: 1, calls: 1, stored: 0 });
  });

  test("records why a call failed, keeping the last success", async () => {
    await link();
    const down = (async () => new Response("", { status: 500 })) as typeof fetch;
    await syncResults(now, { fetcher: down });
    expect(await getSyncStatus()).toEqual({ last_try_at: now, last_ok_at: null, last_error: "HTTP 500" });
  });

  test("links the government lottery and keeps its first prize", async () => {
    const gov = await addLotto("gov", "thai_gov");
    expect(await link(gov)).toEqual({ ok: true });
    lotto = gov;
    const draw = await addRound("2026-12-04", now - 60_000);
    answer = { number: "272375", under: "83" };
    await sync(now);
    expect(await fetchedFor([draw])).toMatchObject([{ number: "272375", under_digits: "83" }]);
  });

  test("links only lotteries it can fill, with a usable code", async () => {
    const many = (
      await run(
        `INSERT INTO lottos (slug, name, short_name, grp, format, schedule, rates, limits, risk)
         VALUES ('many', 'many', 'many', 'foreign', 'standard', '{"kind":"interval","firstClose":"06:00","everyMin":15,"count":10}', '{}', '{}', '{}')`,
      )
    ).lastId;
    invalidate("lottos");
    expect(await link(many)).toEqual({ ok: false, reason: "notEligible" });
    expect(await saveLink(lotto, { slug: "a b", dayOffset: 0, enabled: true }, STAFF, now)).toEqual({ ok: false, reason: "badSlug" });
    expect(await saveLink(999_999, { slug: "a", dayOffset: 0, enabled: true }, STAFF, now)).toEqual({ ok: false, reason: "notFound" });
  });

  const status = async (id: number) => (await q1<{ status: string; result: string | null; resulted_by: number | null }>("SELECT status, result, resulted_by FROM rounds WHERE id = ?", id))!;

  test("pays a standard round as soon as the API answers", async () => {
    await link();
    await sync(now);
    expect(await publishFetched(now)).toBe(1);
    const r = await status(round);
    expect(r).toMatchObject({ status: "resulted", resulted_by: null });
    expect(JSON.parse(r.result!)).toEqual({ top3: "025", bottom2: "58" });
    expect(await q("SELECT action FROM audit_log WHERE target = ?", `round:${round}`)).toEqual([{ action: "round.result.api" }]);
    expect(await publishFetched(now)).toBe(0);
  });

  test("pays the government lottery from its first prize and bottom two", async () => {
    const gov = await addLotto("gov", "thai_gov");
    await link(gov);
    lotto = gov;
    const draw = await addRound("2026-12-04", now - 60_000);
    answer = { number: "272375", under: "83" };
    await sync(now);
    expect(await publishFetched(now)).toBe(1);
    expect(JSON.parse((await status(draw)).result!)).toEqual({ first6: "272375", top3: "375", bottom2: "83" });
  });

  test("leaves a changed answer and a switched-off link for staff", async () => {
    await link();
    await sync(now);
    await run("UPDATE lotto_api_results SET changed_at = ? WHERE round_id = ?", now, round);
    expect(await publishFetched(now)).toBe(0);
    await run("UPDATE lotto_api_results SET changed_at = NULL WHERE round_id = ?", round);
    await saveLink(lotto, { slug: "a", dayOffset: 0, enabled: false }, STAFF, now);
    expect(await publishFetched(now)).toBe(0);
    expect((await status(round)).status).toBe("scheduled");
  });

  test("keeps comparing a round it paid itself, so a corrected answer is flagged", async () => {
    await link();
    await sync(now);
    await publishFetched(now);
    answer = { number: "89026", under: "58" };
    await sync(now + 2 * 60_000);
    expect(await changedResulted(now + 2 * 60_000)).toHaveLength(1);
    calls = [];
    await sync(now + 4 * 60 * 60_000);
    expect(calls).toEqual([]);
  });

  test("after the first hours, rechecks a paid round only every quarter hour, and stops after a day", async () => {
    await link();
    await sync(now);
    await publishFetched(now);
    const hour = 60 * 60_000;
    calls = [];
    await sync(now + 4 * hour);
    expect(calls).toHaveLength(1);
    calls = [];
    await sync(now + 4 * hour + 2 * 60_000);
    expect(calls).toEqual([]);
    await sync(now + 4 * hour + 16 * 60_000);
    expect(calls).toHaveLength(1);
    calls = [];
    await sync(now + 25 * hour);
    expect(calls).toEqual([]);
  });

  test("pays a Lao lottery only when its four digits agree with the bottom two", async () => {
    const lao = await addLotto("lao", "laos4");
    await link(lao);
    lotto = lao;
    const draw = await addRound("2026-12-04", now - 60_000);
    answer = { number: "05837", under: "05" };
    await sync(now);
    expect(await publishFetched(now)).toBe(0);
    expect((await status(draw)).status).toBe("scheduled");
    await run("UPDATE lotto_api_results SET number = '35169', under_digits = '51' WHERE round_id = ?", draw);
    expect(await publishFetched(now)).toBe(1);
    expect(JSON.parse((await status(draw)).result!)).toEqual({ top4: "5169", top3: "169", bottom2: "51" });
  });

  test("pays nothing while auto-pay is paused, and again once it is back on", async () => {
    await link();
    await sync(now);
    await setSetting("autoPay", { enabled: false, maxBaht: 0 });
    expect(await publishFetched(now)).toBe(0);
    expect((await status(round)).status).toBe("scheduled");
    await setSetting("autoPay", { enabled: true, maxBaht: 0 });
    expect(await publishFetched(now)).toBe(1);
  });

  test("a ceiling holds a round that would pay more than it, and pays it once the ceiling allows", async () => {
    await link();
    await sync(now);
    const user = (await run("INSERT INTO users (password_hash, ref_code, created_at) VALUES ('x', 'CEIL0001', 1)")).lastId;
    const bill = (await run("INSERT INTO bills (code, user_id, round_id, total_stake, created_at) VALUES ('CPCEIL', ?, ?, 1000, 1)", user, round)).lastId;
    // "89025" pays top two 25: 950 baht.
    await run("INSERT INTO bill_items (bill_id, round_id, bet_type, number, stake, segments, rate100, potential) VALUES (?, ?, 'top2', '25', 10, '[]', 9500, 95000)", bill, round);
    try {
      await setSetting("autoPay", { enabled: true, maxBaht: 500 });
      expect(await publishFetched(now)).toBe(0);
      expect((await status(round)).status).toBe("scheduled");
      expect(await heldRounds()).toEqual(new Map([[round, 95000]]));
      await setSetting("autoPay", { enabled: true, maxBaht: 1000 });
      expect(await publishFetched(now)).toBe(1);
      expect((await status(round)).status).toBe("resulted");
      expect(await heldRounds()).toEqual(new Map());
    } finally {
      await setSetting("autoPay", { enabled: true, maxBaht: 0 });
    }
  });

  test("never pays rounds older than the fetch window", async () => {
    await link();
    await sync(now);
    expect(await publishFetched(now + 4 * 24 * 60 * 60_000)).toBe(0);
  });
});

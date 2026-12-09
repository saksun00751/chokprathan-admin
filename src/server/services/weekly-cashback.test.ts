import { beforeEach, describe, expect, test } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { json, q, q1, run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { payWeeklyCashback } from "./weekly-cashback";

const WEEKLY = json.str({ cashbackBp: 0, aff1Bp: 0, aff2Bp: 0 });
const LEGACY = json.str({ cashbackBp: 500, aff1Bp: 0, aff2Bp: 0 });
/** The week of Monday 7 to Sunday 13 December 2026, paid from Monday the 14th. */
const SUN_LATE = bkkMs(2026, 12, 13, 23, 59, 30);
const WED = bkkMs(2026, 12, 9, 12);
const AFTER = bkkMs(2026, 12, 14, 6);

describe.skipIf(!hasTestDb)("cashback on the net loss of a week", () => {
  let round: number;
  let weekly: number;
  let legacy: number;
  let n = 0;

  const member = async () => (await run("INSERT INTO users (password_hash, ref_code, created_at) VALUES ('x', ?, 1)", `WK${String(++n).padStart(6, "0")}`)).lastId;
  const bill = (user: number, status: "won" | "lost", stake: number, payout: number, settledAt: number, runId = weekly) =>
    run(
      "INSERT INTO bills (code, user_id, round_id, total_stake, total_payout, status, settled_at, settlement_run_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)",
      `CPWK${++n}`,
      user,
      round,
      stake,
      payout,
      status,
      settledAt,
      runId,
    );
  const cashback = async (user: number) => Number((await q1<{ c: number }>("SELECT cashback_balance AS c FROM users WHERE id = ?", user))!.c);
  const rows = (user: number) => q("SELECT week_key, net_loss, bp, amount FROM cashback_weekly WHERE user_id = ? ORDER BY week_key", user);

  beforeEach(async () => {
    await resetDb();
    for (const t of ["bills", "settlement_runs", "rounds", "lottos", "users", "settings", "system_status"]) await run(`DELETE FROM ${t}`);
    await run("INSERT INTO settings (`key`, `value`, updated_at) VALUES ('rewards', ?, 1)", json.str({ cashbackBp: 1000, aff1Bp: 0, aff2Bp: 0 }));
    const lotto = (await run("INSERT INTO lottos (slug, name, short_name, grp, format, schedule, rates, limits, risk) VALUES ('wk','w','w','foreign','standard','{}','{}','{}','{}')")).lastId;
    round = (await run("INSERT INTO rounds (lotto_id, day_key, opens_at, closes_at, draw_at, status, settled_at) VALUES (?, '2026-12-08', 1, 2, 3, 'resulted', 3)", lotto)).lastId;
    weekly = (await run("INSERT INTO settlement_runs (round_id, kind, status, rewards, created_at) VALUES (?, 'result', 'done', ?, 1)", round, WEEKLY)).lastId;
    legacy = (await run("INSERT INTO settlement_runs (round_id, kind, status, rewards, created_at) VALUES (?, 'result', 'done', ?, 1)", round, LEGACY)).lastId;
  });

  test("pays a share of the week's net loss into the cashback wallet, once", async () => {
    const user = await member();
    await bill(user, "lost", 100_000, 0, WED);
    await bill(user, "won", 50_000, 90_000, WED + 60_000);
    // Paid 150,000, won back 90,000: lost 60,000, 10% back.
    expect(await payWeeklyCashback(AFTER)).toBe(1);
    expect(await cashback(user)).toBe(6000);
    expect(await rows(user)).toEqual([{ week_key: "2026-12-07", net_loss: 60_000, bp: 1000, amount: 6000 }]);
    expect(await q1("SELECT type, amount, ref FROM transactions WHERE user_id = ?", user)).toMatchObject({ type: "cashback_earn", amount: 6000, ref: "2026-12-07" });
    // Again, and again later: nothing more.
    expect(await payWeeklyCashback(AFTER + 60_000)).toBe(0);
    expect(await payWeeklyCashback(AFTER + 3_600_000)).toBe(0);
    expect(await cashback(user)).toBe(6000);
  });

  test("pays nothing for a week the member did not lose", async () => {
    const user = await member();
    await bill(user, "lost", 10_000, 0, WED);
    await bill(user, "won", 10_000, 50_000, WED);
    expect(await payWeeklyCashback(AFTER)).toBe(0);
    expect(await cashback(user)).toBe(0);
    expect(await rows(user)).toEqual([]);
  });

  test("leaves out bills a run from before cashback went weekly already paid back per bill", async () => {
    const user = await member();
    await bill(user, "lost", 100_000, 0, WED, legacy);
    expect(await payWeeklyCashback(AFTER)).toBe(0);
    expect(await cashback(user)).toBe(0);
    // Only the weekly bill counts when both are in the week.
    await bill(user, "lost", 20_000, 0, WED + 1000);
    await run("DELETE FROM system_status");
    expect(await payWeeklyCashback(AFTER + 1000)).toBe(1);
    expect(await cashback(user)).toBe(2000);
  });

  test("a bill settled at the last second of Sunday is in that week, one a second later in the next", async () => {
    const a = await member();
    const b = await member();
    await bill(a, "lost", 10_000, 0, SUN_LATE);
    await bill(b, "lost", 10_000, 0, bkkMs(2026, 12, 14, 0, 0, 1));
    expect(await payWeeklyCashback(AFTER)).toBe(1);
    expect(await cashback(a)).toBe(1000);
    expect(await cashback(b)).toBe(0);
    // The next week is paid once it is over.
    expect(await payWeeklyCashback(bkkMs(2026, 12, 21, 6))).toBe(1);
    expect(await cashback(b)).toBe(1000);
  });

  test("waits for the grace after a week ends", async () => {
    const user = await member();
    await bill(user, "lost", 10_000, 0, WED);
    expect(await payWeeklyCashback(bkkMs(2026, 12, 14, 1))).toBe(0);
    expect(await payWeeklyCashback(bkkMs(2026, 12, 14, 3))).toBe(1);
  });

  test("pays the weeks missed while it was not running, each on its own net loss", async () => {
    const user = await member();
    await bill(user, "lost", 10_000, 0, WED);
    await bill(user, "lost", 30_000, 0, WED + 7 * 24 * 3_600_000);
    expect(await payWeeklyCashback(bkkMs(2026, 12, 29))).toBe(2);
    expect(await rows(user)).toEqual([
      { week_key: "2026-12-07", net_loss: 10_000, bp: 1000, amount: 1000 },
      { week_key: "2026-12-14", net_loss: 30_000, bp: 1000, amount: 3000 },
    ]);
    expect(await cashback(user)).toBe(4000);
  });

  test("uses the rate in settings, and a share that rounds to nothing is not looked at again", async () => {
    const user = await member();
    await bill(user, "lost", 5, 0, WED);
    await run("UPDATE settings SET `value` = ? WHERE `key` = 'rewards'", json.str({ cashbackBp: 500, aff1Bp: 0, aff2Bp: 0 }));
    expect(await payWeeklyCashback(AFTER)).toBe(0);
    expect(await rows(user)).toEqual([{ week_key: "2026-12-07", net_loss: 5, bp: 500, amount: 0 }]);
    expect(await q("SELECT 1 FROM transactions WHERE user_id = ?", user)).toEqual([]);
  });
});

import "server-only";
import { addDays } from "@/core/rules/time";
import { dueWeeks, nextWeek, rebateOf, weekOf, weekRange } from "@/domain/weekly-cashback";
import { q, q1, run, tx } from "@/server/db";
import { getSetting } from "./settings";
import { move } from "./wallet";

/**
 * Cashback: each member gets back a share (settings, rewards.cashbackBp) of what they lost over a week
 * (Monday to Sunday, Bangkok), paid into the cashback wallet once the week is over. Net loss is what the
 * week's settled bills cost minus what they paid out; a week that was not lost pays nothing.
 *
 * Only bills settled by a run that paid no cashback per bill count (its stored cashbackBp is 0), so a
 * bill is never paid back twice: once per bill by the old way, and again here. A correction after a week
 * was paid does not change that week's payment.
 */

const DONE = "weekly_cashback_done";
const PER_RUN = 200;

/** Bills settled by a run that paid no cashback per bill. NULL (no run, or no rate stored) never counts. */
const WEEKLY_ERA = "CAST(JSON_VALUE(s.rewards, '$.cashbackBp') AS SIGNED) = 0";

const readDone = async () => (await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", DONE))?.value ?? null;
const writeDone = (week: string, now: number) =>
  run(
    "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
    DONE,
    week,
    now,
  );

/** The first week with a bill of the weekly kind, or null while there is none. */
async function firstWeek(): Promise<string | null> {
  const row = await q1<{ at: number | null }>(
    `SELECT MIN(b.settled_at) AS at FROM bills b JOIN settlement_runs s ON s.id = b.settlement_run_id
     WHERE b.status IN ('won','lost') AND ${WEEKLY_ERA}`,
  );
  return row?.at ? weekOf(Number(row.at)) : null;
}

/**
 * Pays every finished week that is not paid yet, oldest first, a limited number of members per call.
 * Safe to call again: a member is paid once per week, and weeks missed while this was not running (or
 * its table was missing) are paid when it is back. Returns how many members were paid.
 */
export async function payWeeklyCashback(now = Date.now()): Promise<number> {
  let done = await readDone();
  if (!done) {
    // The first week with a bill of the weekly kind; remembered, so the scan is not repeated.
    const first = await firstWeek();
    if (!first) return 0;
    done = addDays(first, -7);
    await writeDone(done, now);
  }
  const from = nextWeek(done);
  const bp = (await getSetting("rewards")).cashbackBp;
  let paid = 0;
  for (const week of dueWeeks(from, now)) {
    const { start, end } = weekRange(week);
    const rows = await q<{ user_id: number; paid: number | string; won: number | string }>(
      `SELECT b.user_id, SUM(b.total_stake) AS paid, SUM(b.total_payout) AS won
       FROM bills b JOIN settlement_runs s ON s.id = b.settlement_run_id
       WHERE b.status IN ('won','lost') AND b.settled_at >= ? AND b.settled_at < ? AND ${WEEKLY_ERA}
         AND NOT EXISTS (SELECT 1 FROM cashback_weekly w WHERE w.user_id = b.user_id AND w.week_key = ?)
       GROUP BY b.user_id HAVING SUM(b.total_stake) > SUM(b.total_payout)
       ORDER BY b.user_id LIMIT ?`,
      start,
      end,
      week,
      PER_RUN,
    );
    for (const r of rows) {
      const netLoss = Number(r.paid) - Number(r.won);
      const amount = rebateOf(netLoss, bp);
      await tx(async () => {
        // The row first: a member already paid for the week is skipped, so a repeat pays nothing. Kept
        // even when it rounds to nothing, so that member is not looked at again.
        const added = await run("INSERT IGNORE INTO cashback_weekly (user_id, week_key, net_loss, bp, amount, created_at) VALUES (?, ?, ?, ?, ?, ?)", r.user_id, week, netLoss, bp, amount, now);
        if (added.changes === 1 && amount > 0) {
          await move(r.user_id, "cashback", amount, "cashback_earn", { ref: week, note: `คืนยอดเสียสุทธิสัปดาห์ ${week} - ${addDays(week, 6)}`, now });
          paid++;
        }
      });
    }
    // Members left in this week: continue next call, and later weeks wait their turn.
    if (rows.length === PER_RUN) return paid;
    await writeDone(week, now);
  }
  return paid;
}

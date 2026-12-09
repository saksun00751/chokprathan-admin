import { json, q1, run } from "@/server/db";

/**
 * Opens the result run of a round the way it was before cashback moved to a weekly payment: with the
 * rewards in settings, cashback per bill included. Settlement resumes a run that is still running, so
 * the next `settlePending` pays under it. For tests of what historical runs, and their corrections, do.
 */
export async function legacyRun(roundId: number) {
  const row = await q1<{ value: string }>("SELECT `value` FROM settings WHERE `key` = 'rewards'");
  await run("INSERT INTO settlement_runs (round_id, kind, rewards, created_at) VALUES (?, 'result', ?, 1)", roundId, row?.value ?? json.str({ cashbackBp: 500, aff1Bp: 80, aff2Bp: 20 }));
}

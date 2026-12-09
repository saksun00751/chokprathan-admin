import "server-only";
import type { RoundResult } from "@/core/rules/types";
import { payoutHeldSql } from "@/domain/payout-hold";
import { errorsT } from "@/i18n/server";
import { json, q, q1, run, tx } from "@/server/db";
import { audit } from "./audit";
import { previewPayout, type PayoutPreview, type Refusal } from "./results";
import { invalidateRoundViews, payRound, type RoundRow } from "./rounds";

/**
 * Results recorded from the result API whose payout waits for staff ("record, staff approve the
 * payout"). Members already see the numbers; no bill is paid until a person approves. A wrong result
 * is withdrawn instead: nothing was paid, so the round simply goes back to be typed.
 */

export interface HeldRound {
  row: RoundRow;
  heldAt: number;
  result: RoundResult;
  preview: PayoutPreview;
}

async function openHolds(opts: { before?: number; limit?: number }): Promise<HeldRound[]> {
  const rows = await q<RoundRow & { held_at: number }>(
    `SELECT r.*, h.held_at FROM rounds r JOIN payout_holds h ON h.round_id = r.id
     WHERE r.status = 'resulted' AND ${payoutHeldSql("r")} AND h.held_at < ? ORDER BY h.held_at LIMIT ?`,
    opts.before ?? Number.MAX_SAFE_INTEGER,
    opts.limit ?? 500,
  );
  return Promise.all(
    rows.flatMap(({ held_at, ...row }) => {
      const result = json.parse<RoundResult | null>(row.result, null);
      return result ? [previewPayout(row.id, result).then((preview) => ({ row, heldAt: held_at, result, preview }))] : [];
    }),
  );
}

/**
 * Rounds waiting for their payout to be approved (held before `before`, if given), oldest first, with
 * what each would pay. A round nobody wins has nothing to approve: it is not listed (see `releaseEmptyHolds`).
 */
export async function listHeld(opts: { before?: number; limit?: number } = {}): Promise<HeldRound[]> {
  return (await openHolds(opts)).filter((h) => h.preview.winners > 0);
}

/**
 * Close the open holds that have no winning bill: results held before only rounds someone wins were
 * held, and bills may have been cancelled since. There is nothing to pay, so the system approves them
 * (no person) and the bills are closed as lost. Returns how many were released.
 */
export async function releaseEmptyHolds(now = Date.now()): Promise<number> {
  const empty = (await openHolds({ limit: 200 })).filter((h) => h.preview.winners === 0);
  let released = 0;
  for (const h of empty) {
    const id = h.row.id;
    const done = await tx(async () => {
      const locked = await lockHeld(id, await errorsT());
      if (!locked.ok) return false;
      await run("UPDATE payout_holds SET approved_at = ? WHERE round_id = ?", now, id);
      await audit(null, "round.payout.release", `round:${id}`, { result: h.result, reason: "no winners" }, now, null);
      return true;
    });
    if (!done) continue;
    invalidateRoundViews(id);
    await payRound(id, now);
    released++;
  }
  return released;
}

/** Lock the round and its open hold, or say why it cannot be acted on. Inside a transaction. */
async function lockHeld(roundId: number, e: Awaited<ReturnType<typeof errorsT>>): Promise<{ ok: true; round: RoundRow } | Refusal> {
  const round = await q1<RoundRow>("SELECT * FROM rounds WHERE id = ? FOR UPDATE", roundId);
  if (!round) return { ok: false, error: e.rounds.notFound };
  const hold = await q1<{ approved_at: number | null; withdrawn_at: number | null }>(
    "SELECT approved_at, withdrawn_at FROM payout_holds WHERE round_id = ? FOR UPDATE",
    roundId,
  );
  if (!hold || hold.approved_at !== null || hold.withdrawn_at !== null || round.status !== "resulted") return { ok: false, error: e.rounds.notHeld };
  return { ok: true, round };
}

/**
 * Approve the payout of a held round, then pay it. Refused while the API has changed or cancelled the
 * answer since it was recorded: that result is withdrawn and typed again instead.
 */
export async function approvePayout(roundId: number, actorId: number, now = Date.now(), ip?: string | null): Promise<{ ok: true } | Refusal> {
  const e = await errorsT();
  const outcome = await tx(async (): Promise<{ ok: true } | Refusal> => {
    const locked = await lockHeld(roundId, e);
    if (!locked.ok) return locked;
    const api = await q1<{ canceled: number; changed_at: number | null }>("SELECT canceled, changed_at FROM lotto_api_results WHERE round_id = ?", roundId);
    if (api && (api.canceled === 1 || api.changed_at !== null)) return { ok: false, error: e.rounds.heldApiChanged };
    await run("UPDATE payout_holds SET approved_by = ?, approved_at = ? WHERE round_id = ?", actorId, now, roundId);
    await audit(actorId, "round.payout.approve", `round:${roundId}`, { result: json.parse(locked.round.result, null) }, now, ip ?? null);
    return { ok: true };
  });
  if (!outcome.ok) return outcome;
  invalidateRoundViews(roundId);
  await payRound(roundId, now);
  return outcome;
}

/**
 * Take back a held result: the round is open for a result again (typed by staff, or cancelled), and the
 * system never records the API's answer for it again. Nothing was paid, so nothing is reversed.
 */
export async function withdrawHeldResult(roundId: number, actorId: number, now = Date.now(), ip?: string | null): Promise<{ ok: true } | Refusal> {
  const e = await errorsT();
  const outcome = await tx(async (): Promise<{ ok: true } | Refusal> => {
    const locked = await lockHeld(roundId, e);
    if (!locked.ok) return locked;
    // Settlement refuses held rounds, so no run can exist; checked so a surprise never loses money.
    if (locked.round.settled_at !== null || (await q1("SELECT 1 FROM settlement_runs WHERE round_id = ? LIMIT 1", roundId)))
      return { ok: false, error: e.rounds.notHeld };
    await run("UPDATE round_results SET status = 'superseded' WHERE round_id = ? AND status = 'confirmed'", roundId);
    await run("UPDATE rounds SET status = 'scheduled', result = NULL, resulted_at = NULL, resulted_by = NULL WHERE id = ?", roundId);
    await run("UPDATE payout_holds SET withdrawn_by = ?, withdrawn_at = ? WHERE round_id = ?", actorId, now, roundId);
    await audit(actorId, "round.payout.withdraw", `round:${roundId}`, { result: json.parse(locked.round.result, null) }, now, ip ?? null);
    return { ok: true };
  });
  if (outcome.ok) invalidateRoundViews(roundId);
  return outcome;
}

import "server-only";
import { orWithoutHolds } from "./payout-hold-check";
import { payoutHeldSql } from "@/domain/payout-hold";
import { autoInput, comparedRows, latestOf, mayLink, pickStores, wantedDate, type Kept, type Waiting } from "@/domain/lotto-api";
import { q, q1, run, withLock } from "@/server/db";
import type { ResultFormat } from "@/core/rules/types";
import type { Fetched } from "@/domain/result-values";
import { fetchApiDay, lottoApiConfigured } from "@/server/lotto-api";
import { audit } from "./audit";
import { getLotto } from "./lottos";
import { previewResult, submitApiResult } from "./results";
import { getSetting } from "./settings";

/**
 * The result API is an extra: a server whose migration (1146) or grants (1142) are not in place yet
 * must still show and pay results typed by hand.
 */
async function optional<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const errno = (error as { errno?: number }).errno;
    if (errno !== 1146 && errno !== 1142) throw error;
    if (errno === 1142) console.error("[lotto results] no database grant yet: run the result API section of scripts/grants.sql");
    return fallback;
  }
}

const GAP_MS = 60_000;
const GIVE_UP_MS = 3 * 24 * 60 * 60_000;
/**
 * How long a round paid from the API is still compared with what the API says, to catch a correction:
 * every fetch for the first hours, when corrections are most likely, then now and then up to a day.
 */
export const RECHECK_FAST_MS = 3 * 60 * 60_000;
export const RECHECK_MS = 24 * 60 * 60_000;
export const RECHECK_SLOW_GAP_MS = 15 * 60_000;
const SLOW_AT = "lotto_recheck_slow_at";

/**
 * False until the migration and grants of the result API are in place, payout_holds (admin migration
 * 10) included: without it nothing can wait for approval, so every round is typed by hand.
 */
export const apiReady = () =>
  optional(async () => {
    for (const table of ["lotto_api_links", "lotto_api_results", "lotto_api_sync", "payout_holds"]) await q(`SELECT 1 FROM ${table} LIMIT 1`);
    return true;
  }, false);

/** Linked rounds past their draw time that have nothing fetched yet. */
const waiting = (now: number) =>
  optional(() => q<Waiting>(
    `SELECT r.id AS round_id, r.draw_at, k.slug, k.day_offset
     FROM rounds r JOIN lotto_api_links k ON k.lotto_id = r.lotto_id AND k.enabled = 1
     LEFT JOIN lotto_api_results f ON f.round_id = r.id AND f.slug = k.slug
     WHERE r.status IN ('scheduled','pending_confirm') AND r.draw_at <= ? AND r.draw_at > ? AND f.round_id IS NULL
     ORDER BY r.draw_at LIMIT 500`,
    now,
    now - GIVE_UP_MS,
  ), []);

type SyncStatus = { last_try_at: number | null; last_ok_at: number | null; last_error: string | null };

export const getSyncStatus = () =>
  optional(async () => (await q1<SyncStatus>("SELECT last_try_at, last_ok_at, last_error FROM lotto_api_sync WHERE id = 1")) ?? null, null);

/** One fetch at a time across every instance: the timer and the "fetch again" button share this lock. */
export const syncResultsLocked = (now: number, opts: { force?: boolean } = {}) => withLock("chokprathan-admin:lotto-sync", () => syncResults(now, opts));

export async function syncResults(now: number, opts: { force?: boolean; fetcher?: typeof fetch } = {}) {
  const none = { waiting: 0, calls: 0, stored: 0 };
  if (!lottoApiConfigured()) return none;
  const rows = await waiting(now);
  const dates = new Set(rows.map((r) => wantedDate(r.draw_at, r.day_offset)));
  // "Fetch again" also re-reads recent days, so a changed result is noticed.
  if (opts.force)
    for (const s of await q<{ api_date: string }>("SELECT DISTINCT api_date FROM lotto_api_results WHERE fetched_at > ?", now - GIVE_UP_MS)) dates.add(s.api_date);
  // Rounds the system paid itself leave the waiting list at once: keep asking for a while so a corrected answer is flagged.
  let slow = false;
  if (!opts.force) {
    const slowAt = Number((await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", SLOW_AT))?.value ?? 0);
    const slowDue = now - slowAt >= RECHECK_SLOW_GAP_MS;
    // A result still waiting for its payout to be approved is compared every time, however old: a
    // change caught before paying is the point of waiting.
    const recheck = (held: string) =>
      q<{ api_date: string; fast: number }>(
        `SELECT f.api_date, MAX(r.resulted_at > ? OR ${held}) AS fast FROM lotto_api_results f JOIN rounds r ON r.id = f.round_id
         WHERE r.status = 'resulted' AND r.resulted_by IS NULL AND (r.resulted_at > ? OR ${held}) AND f.changed_at IS NULL
         GROUP BY f.api_date`,
        now - RECHECK_FAST_MS,
        now - RECHECK_MS,
      );
    const paid = await optional(() => orWithoutHolds(() => recheck(payoutHeldSql("r")), () => recheck("FALSE")), []);
    for (const s of paid)
      if (Number(s.fast) === 1) dates.add(s.api_date);
      else if (slowDue) {
        dates.add(s.api_date);
        slow = true;
      }
  }
  if (dates.size === 0) return none;
  const last = (await getSyncStatus())?.last_try_at ?? 0;
  if (!opts.force && now - last < GAP_MS) return { ...none, waiting: rows.length };

  let calls = 0;
  let stored = 0;
  let error: string | null = null;
  for (const date of dates) {
    const answer = await fetchApiDay(date, opts.fetcher);
    calls++;
    if (!answer.ok) {
      error = answer.error;
      continue;
    }
    for (const p of pickStores(rows, date, answer.entries)) {
      await run(
        `INSERT INTO lotto_api_results (round_id, slug, api_date, number, under_digits, canceled, raw, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE slug = VALUES(slug), api_date = VALUES(api_date), number = VALUES(number), under_digits = VALUES(under_digits),
           canceled = VALUES(canceled), raw = VALUES(raw), fetched_at = VALUES(fetched_at), changed_at = NULL, latest_raw = NULL`,
        p.roundId,
        p.slug,
        date,
        p.number,
        p.under,
        p.canceled ? 1 : 0,
        answer.raw.get(p.slug) ?? "{}",
        now,
      );
      stored++;
    }
    const kept = await q<Kept>("SELECT round_id, slug, number, under_digits, canceled FROM lotto_api_results WHERE api_date = ?", date);
    for (const c of comparedRows(kept, date, answer.entries)) {
      const raw = answer.raw.get(c.slug) ?? "{}";
      if (c.same) await run("UPDATE lotto_api_results SET latest_raw = ? WHERE round_id = ? AND changed_at IS NOT NULL", raw, c.roundId);
      else await run("UPDATE lotto_api_results SET changed_at = COALESCE(changed_at, ?), latest_raw = ? WHERE round_id = ?", now, raw, c.roundId);
    }
  }
  await run(
    `INSERT INTO lotto_api_sync (id, last_try_at, last_ok_at, last_error) VALUES (1, ?, ?, ?)
     ON DUPLICATE KEY UPDATE last_try_at = VALUES(last_try_at), last_ok_at = COALESCE(VALUES(last_ok_at), last_ok_at), last_error = VALUES(last_error)`,
    now,
    error ? null : now,
    error,
  );
  // Written once the older days were really asked for, not when the gap above turned the run away.
  if (slow)
    await run(
      "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
      SLOW_AT,
      String(now),
      now,
    );
  return { waiting: rows.length, calls, stored };
}

type Ready = { round_id: number; slug: string; format: ResultFormat; number: string | null; under_digits: string | null; canceled: number };

/**
 * Pay closed rounds from what the API answered, as soon as it answers. Only an answer the API still
 * gives counts (one it has changed waits for staff), only through a link that is on, and only for
 * rounds drawn within the fetch window, so switching this on never pays old rounds in one go.
 * In approve mode the result is recorded the same way but its payout waits for staff; a round whose
 * API result staff withdrew is never recorded again.
 */
export async function publishFetched(now: number, limit = 100): Promise<number> {
  if (!lottoApiConfigured()) return 0;
  const auto = await getSetting("autoPay");
  // Paused: answers are still fetched and filled in for staff, but nothing is paid.
  if (!auto.enabled) {
    await saveHeld(new Map(), now);
    return 0;
  }
  const rows = await optional(() => q<Ready>(
    `SELECT r.id AS round_id, f.slug, l.format, f.number, f.under_digits, f.canceled
     FROM lotto_api_results f
     JOIN rounds r ON r.id = f.round_id
     JOIN lottos l ON l.id = r.lotto_id
     JOIN lotto_api_links k ON k.lotto_id = r.lotto_id AND k.slug = f.slug AND k.enabled = 1
     WHERE r.status IN ('scheduled','pending_confirm') AND r.closes_at <= ? AND r.draw_at > ?
       AND f.canceled = 0 AND f.changed_at IS NULL AND l.format IN ('standard','thai_gov','laos4')
       AND NOT EXISTS (SELECT 1 FROM bill_items i WHERE i.round_id = r.id AND i.status = 'pending' AND i.bet_type IN ('front3','bottom3'))
       AND NOT EXISTS (SELECT 1 FROM payout_holds h WHERE h.round_id = r.id)
     ORDER BY r.draw_at LIMIT ?`,
    now,
    now - GIVE_UP_MS,
    limit,
  ), []);
  let paid = 0;
  const held = new Map<number, number>();
  for (const r of rows) {
    const input = autoInput(r.format, { number: r.number, under: r.under_digits, canceled: r.canceled === 1 });
    if (!input) continue;
    try {
      // Above the ceiling a person looks first. The round is closed, so what it would pay cannot change.
      // With approval on every payout is looked at anyway.
      if (!auto.approve && auto.maxBaht > 0) {
        const preview = await previewResult(r.round_id, input, now);
        if (!preview.ok) continue;
        if (preview.preview.payout > auto.maxBaht * 100) {
          held.set(r.round_id, preview.preview.payout);
          continue;
        }
      }
      const outcome = await submitApiResult(r.round_id, input, r.slug, now, auto.approve);
      if (outcome.ok) paid++;
      else console.error(`[lotto results] round ${r.round_id} not paid from the API: ${outcome.error}`);
    } catch (error) {
      console.error(`[lotto results] round ${r.round_id} failed:`, error instanceof Error ? error.message : error);
    }
  }
  await saveHeld(held, now);
  return paid;
}

const HELD = "auto_pay_held";

/** Rounds the system did not pay because they would pay more than the ceiling: round id to satang. */
export async function heldRounds(): Promise<Map<number, number>> {
  const row = await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", HELD);
  const parsed = row ? (JSON.parse(row.value) as Record<string, number>) : {};
  return new Map(Object.entries(parsed).map(([id, payout]) => [Number(id), payout]));
}

/** Rewritten on every run, so a round paid or typed by staff drops off by itself. Written only when it changes. */
async function saveHeld(held: Map<number, number>, now: number) {
  const value = JSON.stringify(Object.fromEntries([...held].sort(([a], [b]) => a - b)));
  const row = await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", HELD);
  if ((row?.value ?? "{}") === value) return;
  await run("INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)", HELD, value, now);
}

export interface LatestFetched { lotto_id: number; day_key: string; number: string | null; under_digits: string | null; canceled: number; fetched_at: number }

/** The newest answer kept for each linked lottery, from the database: the API is not called. */
export const latestFetched = () =>
  optional(() => q<LatestFetched>(
    `SELECT r.lotto_id, r.day_key, f.number, f.under_digits, f.canceled, f.fetched_at
     FROM lotto_api_results f JOIN rounds r ON r.id = f.round_id
     WHERE f.round_id = (SELECT f2.round_id FROM lotto_api_results f2 JOIN rounds r2 ON r2.id = f2.round_id WHERE r2.lotto_id = r.lotto_id ORDER BY r2.draw_at DESC LIMIT 1)`,
  ), []);

export interface LinkRow { lotto_id: number; slug: string; day_offset: number; enabled: number }

export const listLinks = () => optional(() => q<LinkRow>("SELECT lotto_id, slug, day_offset, enabled FROM lotto_api_links"), []);

export async function saveLink(lottoId: number, v: { slug: string; dayOffset: 0 | -1; enabled: boolean }, actorId: number, now = Date.now()) {
  if (!(await apiReady())) return { ok: false as const, reason: "notReady" as const };
  const lotto = await getLotto(lottoId);
  if (!lotto) return { ok: false as const, reason: "notFound" as const };
  if (v.enabled && !mayLink(lotto.format, lotto.schedule.kind)) return { ok: false as const, reason: "notEligible" as const };
  if (!/^[a-z0-9_-]{1,64}$/.test(v.slug)) return { ok: false as const, reason: "badSlug" as const };
  await run(
    `INSERT INTO lotto_api_links (lotto_id, slug, day_offset, enabled, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE slug = VALUES(slug), day_offset = VALUES(day_offset), enabled = VALUES(enabled), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
    lottoId,
    v.slug,
    v.dayOffset,
    v.enabled ? 1 : 0,
    actorId,
    now,
  );
  await audit(actorId, "lotto.api_link", `lotto:${lottoId}`, v, now);
  return { ok: true as const };
}

export interface FetchedRow { round_id: number; number: string | null; under_digits: string | null; canceled: number; fetched_at: number; changed_at: number | null; latest_raw: string | null }

/** What was fetched for these rounds, only while their lottery is still linked to the same entry. */
export async function fetchedFor(roundIds: number[]): Promise<FetchedRow[]> {
  if (roundIds.length === 0) return [];
  return optional(
    () =>
      q<FetchedRow>(
        `SELECT f.round_id, f.number, f.under_digits, f.canceled, f.fetched_at, f.changed_at, f.latest_raw
         FROM lotto_api_results f JOIN rounds r ON r.id = f.round_id JOIN lotto_api_links k ON k.lotto_id = r.lotto_id AND k.slug = f.slug AND k.enabled = 1
         WHERE f.round_id IN (${roundIds.map(() => "?").join(",")})`,
        ...roundIds,
      ),
    [],
  );
}

/**
 * Paid rounds whose result the API has changed in the last few days. A result still waiting for its
 * payout to be approved is left out: nothing was paid, and the approvals list shows the change.
 */
export const changedResulted = (now: number) => {
  const changed = (held: string) =>
    q<{ round_id: number }>(
      `SELECT f.round_id FROM lotto_api_results f JOIN rounds r ON r.id = f.round_id
       WHERE r.status = 'resulted' AND f.changed_at > ?${held} ORDER BY f.changed_at DESC LIMIT 20`,
      now - GIVE_UP_MS,
    );
  return optional(() => orWithoutHolds(() => changed(` AND NOT ${payoutHeldSql("r")}`), () => changed("")), []);
};

export const toFetched = (f: FetchedRow): Fetched => ({ number: f.number, under: f.under_digits, canceled: f.canceled === 1, fetchedAt: f.fetched_at, changed: f.changed_at !== null, latest: f.changed_at === null ? null : latestOf(f.latest_raw) });

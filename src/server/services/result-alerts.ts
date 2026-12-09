import "server-only";
/**
 * Alerts about automatic results, pushed to LINE through the official Messaging API: a changed answer
 * after paying, a cancelled draw, a round held above the payout ceiling, a recorded result whose payout
 * has waited too long for approval, and a fetch that keeps failing.
 * Not through the LINE connection on /line: that one only reads, and sending from it risks the account.
 */
import { orWithoutHolds } from "./payout-hold-check";
import { formatBaht } from "@/core/rules/money";
import { compose, FETCH_DOWN_AFTER_MS, markSent, recipients, unsent, type Alert, type Sent } from "@/domain/result-alerts";
import { LOCALES, type Locale } from "@/i18n/config";
import { loadDict, type Dict } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { lottoName, roundName } from "@/i18n/labels";
import { lottoApiConfigured } from "@/server/lotto-api";
import { APPROVAL_LATE_MS } from "@/domain/payout-hold";
import { q, q1, run, withLock } from "@/server/db";
import { changedResulted, getSyncStatus, heldRounds } from "./lotto-sync";
import { listHeld } from "./payout-holds";
import { listLottos } from "./lottos";
import { toRound, type RoundRow } from "./rounds";

const PUSH_URL = "https://api.line.me/v2/bot/message/push";
const SENT = "line_alerts_sent";
const STATUS = "line_alerts_status";
/** After a failed send, wait this long before trying again. */
const RETRY_MS = 5 * 60_000;
const WINDOW_MS = 3 * 24 * 60 * 60_000;

const token = () => process.env.LINE_ALERT_TOKEN?.trim() || "";
const targets = () => recipients(process.env.LINE_ALERT_TO);
const alertLang = (): Locale => {
  const l = process.env.LINE_ALERT_LANG?.trim() as Locale | undefined;
  return l && LOCALES.includes(l) ? l : "th";
};

export const lineAlertsConfigured = () => token() !== "" && targets().length > 0;
export const lineAlertRecipients = () => targets().length;

export interface AlertStatus { at: number; error: string | null }

async function readJson<T>(name: string, fallback: T): Promise<T> {
  const row = await q1<{ value: string }>("SELECT `value` FROM system_status WHERE name = ?", name);
  try {
    return row ? (JSON.parse(row.value) as T) : fallback;
  } catch {
    return fallback;
  }
}

const writeJson = (name: string, value: unknown, now: number) =>
  run(
    "INSERT INTO system_status (name, `value`, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), updated_at = VALUES(updated_at)",
    name,
    JSON.stringify(value),
    now,
  );

export const lineAlertStatus = () => readJson<AlertStatus | null>(STATUS, null);

async function push(to: string, text: string, fetcher: typeof fetch = fetch) {
  const res = await fetcher(PUSH_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages: [{ type: "text", text }] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`LINE ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
}

/** Sends to every recipient. Ok when at least one got it; the error names the ones that did not. */
async function pushAll(text: string, fetcher?: typeof fetch): Promise<{ delivered: boolean; error: string | null }> {
  const results = await Promise.allSettled(targets().map((to) => push(to, text, fetcher)));
  const failed = results.flatMap((r) => (r.status === "rejected" ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
  return { delivered: failed.length < results.length, error: failed.length ? failed.join(" · ") : null };
}

/** Everything that deserves a person's attention right now, worded for LINE. Reads only. */
export async function collectAlerts(now: number, lang: Locale, t: Dict): Promise<Alert[]> {
  const a = t.admin.ops.lineAlerts;
  const [changed, canceled, held, status, waiting] = await Promise.all([
    changedResulted(now),
    q<{ round_id: number }>(
      `SELECT f.round_id FROM lotto_api_results f JOIN rounds r ON r.id = f.round_id
       WHERE f.canceled = 1 AND r.status IN ('scheduled','pending_confirm') AND f.fetched_at > ?`,
      now - WINDOW_MS,
    ).catch(() => []),
    heldRounds(),
    getSyncStatus(),
    orWithoutHolds(() => listHeld({ before: now - APPROVAL_LATE_MS + 1 }), async () => []),
  ]);
  const late = waiting;
  const ids = [...new Set([...changed.map((c) => c.round_id), ...canceled.map((c) => c.round_id), ...held.keys(), ...late.map((w) => w.row.id)])];
  const rounds = ids.length ? await q<RoundRow>(`SELECT * FROM rounds WHERE id IN (${ids.map(() => "?").join(",")})`, ...ids) : [];
  const lottos = new Map((await listLottos({ includeDisabled: true })).map((l) => [l.id, l]));
  const named = new Map(
    rounds.map((r) => {
      const round = toRound(r);
      const lotto = lottos.get(round.lottoId);
      return [r.id, { lotto: lotto ? lottoName(lotto, lang, t) : `#${round.lottoId}`, round: roundName(round, lang, t) }];
    }),
  );
  const name = (id: number) => named.get(id) ?? { lotto: `#${id}`, round: "" };

  const out: Alert[] = [
    ...changed.map((c) => ({ key: `changed:${c.round_id}`, kind: "changed" as const, line: fmt(a.changed, name(c.round_id)) })),
    ...canceled.map((c) => ({ key: `canceled:${c.round_id}`, kind: "canceled" as const, line: fmt(a.canceled, name(c.round_id)) })),
    ...[...held].map(([id, payout]) => ({
      key: `held:${id}`,
      kind: "held" as const,
      line: fmt(a.held, { ...name(id), payout: formatBaht(payout, { decimals: "auto" }) }),
    })),
    // Once per hold: approving or withdrawing ends it, a new hold of the same round is a new time.
    ...late.map((w) => ({
      key: `awaiting:${w.row.id}:${w.heldAt}`,
      kind: "awaiting" as const,
      line: fmt(a.awaiting, { ...name(w.row.id), minutes: String(Math.round(APPROVAL_LATE_MS / 60_000)), payout: formatBaht(w.preview.payout, { decimals: "auto" }) }),
    })),
  ];
  // Only while it is still being tried: with nothing to fetch the last error stays, but nothing is failing.
  const lastOk = status?.last_ok_at ?? null;
  const trying = (status?.last_try_at ?? 0) > now - FETCH_DOWN_AFTER_MS;
  if (status?.last_error && trying && (lastOk === null || now - lastOk > FETCH_DOWN_AFTER_MS)) {
    const error = status.last_error.slice(0, 200);
    out.push({
      key: `fetchDown:${lastOk ?? 0}`,
      kind: "fetchDown",
      line: lastOk === null ? fmt(a.fetchNever, { error }) : fmt(a.fetchDown, { minutes: String(Math.round((now - lastOk) / 60_000)), error }),
    });
  }
  return out;
}

let failedAt = 0;

/** Sends what is new since the last run, as one message. Called from the scheduler. */
export async function sendResultAlerts(now = Date.now(), fetcher?: typeof fetch): Promise<number> {
  if (!lineAlertsConfigured() || !lottoApiConfigured() || now - failedAt < RETRY_MS) return 0;
  const lang = alertLang();
  const t = await loadDict(lang);
  const sent = await readJson<Sent>(SENT, {});
  let fresh: Alert[];
  try {
    fresh = unsent(await collectAlerts(now, lang, t), sent);
  } catch (error) {
    // Shown on the settings card: alerts that cannot be worked out must not look like a quiet day.
    const message = error instanceof Error ? error.message : String(error);
    await writeJson(STATUS, { at: now, error: message.slice(0, 300) } satisfies AlertStatus, now);
    failedAt = now;
    throw error;
  }
  if (fresh.length === 0) return 0;
  const { text, keys } = compose(t.admin.ops.lineAlerts.title, t.admin.ops.lineAlerts.more, fresh);
  const { delivered, error } = await pushAll(text, fetcher);
  await writeJson(STATUS, { at: now, error } satisfies AlertStatus, now);
  if (!delivered) {
    failedAt = now;
    console.error(`[line alerts] not sent: ${error}`);
    return 0;
  }
  await writeJson(SENT, markSent(sent, keys, now), now);
  return keys.length;
}

/** One run at a time across instances, outside the tick lock: LINE being slow must not hold up payouts. */
export const sendResultAlertsLocked = (now: number) => withLock("chokprathan-admin:line-alerts", () => sendResultAlerts(now));

/** A test message from the back office. */
export async function sendTestAlert(now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!lineAlertsConfigured()) return { ok: false, error: "not configured" };
  const t = await loadDict(alertLang());
  const { delivered, error } = await pushAll(t.admin.ops.lineAlerts.test);
  await writeJson(STATUS, { at: now, error } satisfies AlertStatus, now);
  return delivered ? { ok: true } : { ok: false, error: error ?? "" };
}

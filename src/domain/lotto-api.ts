import { z } from "zod";
import { addDays, dayKey } from "@/core/rules/time";
import type { ResultFormat, Schedule } from "@/core/rules/types";

const resultSchema = z.union([
  z.object({ isCanceled: z.literal(false), number: z.string().regex(/^\d{3,7}$/), under: z.string().regex(/^\d{2}$/), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ isCanceled: z.literal(true), number: z.string().max(16), under: z.string().max(8), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
]);
const entrySchema = z.object({ en: z.string().min(1).max(64), th: z.string().default(""), time: z.string().default(""), result: z.unknown() });

export interface ApiEntry {
  slug: string;
  th: string;
  time: string;
  /** null: not drawn yet, or not readable. */
  result: { number: string; under: string; date: string; canceled: boolean } | null;
}

/** The answer of `/data/result?date=`. One broken entry never costs the others. */
export function parseApiDay(body: unknown): ApiEntry[] | null {
  const list = z.object({ status: z.literal(true), data: z.array(z.unknown()) }).safeParse(body);
  if (!list.success) return null;
  return list.data.data.flatMap((raw) => {
    const e = entrySchema.safeParse(raw);
    if (!e.success) return [];
    const r = resultSchema.safeParse(e.data.result);
    const result = r.success ? { number: r.data.number, under: r.data.under, date: r.data.date, canceled: r.data.isCanceled } : null;
    return [{ slug: e.data.en, th: e.data.th, time: e.data.time, result }];
  });
}

export function standardBoxes(number: string, under: string) {
  return /^\d{3,7}$/.test(number) && /^\d{2}$/.test(under) ? { top3: number.slice(-3), bottom2: under } : null;
}

/**
 * The four digits of a Lao lottery: the last four of the number, but only when they agree with the
 * bottom two the API gives. Lao entries do not all cut their bottom two from the same place, so an
 * entry that disagrees fills nothing and staff type its result; a guess is never paid.
 */
export function laosBoxes(number: string, under: string) {
  if (!/^\d{4,7}$/.test(number) || !/^\d{2}$/.test(under)) return null;
  const top4 = number.slice(-4);
  return top4.slice(0, 2) === under ? { top4 } : null;
}

/** The result boxes an answer fills, by format: all of them, or none. */
export function apiBoxes(format: ResultFormat, number: string, under: string) {
  if (format === "standard") return standardBoxes(number, under);
  if (format === "laos4") return laosBoxes(number, under);
  return format === "thai_gov" && /^\d{6}$/.test(number) && /^\d{2}$/.test(under) ? { first6: number, bottom2: under } : null;
}

/**
 * What the system may pay on its own from one fetched answer: every box the format has. A cancelled
 * draw (a full refund) is left for staff.
 */
export function autoInput(format: ResultFormat, f: { number: string | null; under: string | null; canceled: boolean }) {
  if (f.canceled || !f.number || !f.under) return null;
  return apiBoxes(format, f.number, f.under);
}

export const wantedDate = (drawAt: number, dayOffset: number) => addDays(dayKey(drawAt), dayOffset);

/** Minutes between two "HH:MM" times, the short way round the clock. */
export function clockGap(a: string, b: string): number | null {
  const min = (v: string) => {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const [x, y] = [min(a), min(b)];
  if (x === null || y === null) return null;
  const d = Math.abs(x - y);
  return Math.min(d, 1440 - d);
}

export const mayLink = (_format: ResultFormat, kind: Schedule["kind"]) => kind !== "interval";

export interface Waiting { round_id: number; draw_at: number; slug: string; day_offset: number }
export interface Kept { round_id: number; slug: string; number: string | null; under_digits: string | null; canceled: number }

/** The entry of one slug, only when it is drawn and really is of that date. */
const drawnOn = (entries: ApiEntry[], slug: string, date: string) => {
  const r = entries.find((e) => e.slug === slug)?.result;
  return r && r.date === date ? r : null;
};

export function pickStores(waiting: Waiting[], date: string, entries: ApiEntry[]) {
  return waiting.flatMap((w) => {
    const r = wantedDate(w.draw_at, w.day_offset) === date ? drawnOn(entries, w.slug, date) : null;
    return r ? [{ roundId: w.round_id, slug: w.slug, number: r.canceled ? null : r.number, under: r.canceled ? null : r.under, canceled: r.canceled }] : [];
  });
}

/** Kept rows the API has an answer for now, and whether it still says the same. */
export function comparedRows(kept: Kept[], date: string, entries: ApiEntry[]) {
  return kept.flatMap((k) => {
    const r = drawnOn(entries, k.slug, date);
    if (!r) return [];
    const same = r.canceled ? k.canceled === 1 : k.canceled === 0 && k.number === r.number && k.under_digits === r.under;
    return [{ roundId: k.round_id, slug: k.slug, same }];
  });
}

export const changedRows = (kept: Kept[], date: string, entries: ApiEntry[]) =>
  comparedRows(kept, date, entries).flatMap(({ roundId, slug, same }) => (same ? [] : [{ roundId, slug }]));

/** The numbers inside an entry kept as text, as the API gave it. */
export function latestOf(raw: string | null): { number: string | null; under: string | null; canceled: boolean } | null {
  let body: unknown;
  try {
    body = JSON.parse(raw ?? "null");
  } catch {
    return null;
  }
  const r = z.object({ result: resultSchema }).safeParse(body);
  if (!r.success) return null;
  const { isCanceled, number, under } = r.data.result;
  return { number: isCanceled ? null : number, under: isCanceled ? null : under, canceled: isCanceled };
}

/** Why "fetch again" did or did not bring anything, so a bare 0 never has to be guessed at. */
export function refetchOutcome(r: { linked: number; waiting: number; calls: number; stored: number }) {
  if (r.stored > 0) return "refetched" as const;
  if (r.linked === 0) return "noLinks" as const;
  if (r.calls === 0) return "noRounds" as const;
  return r.waiting > 0 ? ("notOut" as const) : ("noNew" as const);
}

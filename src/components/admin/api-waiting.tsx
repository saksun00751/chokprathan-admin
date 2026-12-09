"use client";

import { Flag } from "@/components/ui/flag";
import { useI18n } from "@/i18n/client";
import { fmt, formatClock, formatNumber } from "@/i18n/format";

export interface WaitingRow { id: number; shortName: string; label: string; flag: string | null; drawAt: number; lateAt: number; bills: number; fetched: boolean }

/** Rounds the API should still answer: nothing to do yet, shown open below the work. */
export function ApiWaiting({ rows }: { rows: WaitingRow[] }) {
  const q = useI18n().t.admin.ops.results.queue;
  if (rows.length === 0) return null;
  return (
    <details open className="rounded-card border border-line bg-surface shadow-card">
      <summary className="flex cursor-pointer list-none flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
        <span className="font-semibold">{fmt(q.waitingTitle, { n: formatNumber(rows.length) })}</span>
        <span className="text-xs text-ink-3">{q.waitingHint}</span>
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
            <Flag code={r.flag} className="size-6" />
            <span className="min-w-0 flex-1 font-medium">
              {r.shortName} <span className="font-normal text-ink-2">{r.label}</span>
            </span>
            <span className="tnum text-xs text-ink-3">
              {r.fetched ? q.waitingGot : fmt(q.waitingDue, { time: formatClock(r.drawAt), late: formatClock(r.lateAt) })}
              {r.bills > 0 && ` · ${fmt(q.bills, { n: formatNumber(r.bills) })}`}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

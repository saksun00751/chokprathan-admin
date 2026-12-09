"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { formatBaht } from "@/core/rules/money";
import type { ResultFormat, RoundResult } from "@/core/rules/types";
import { ApiChanged } from "@/components/admin/api-result-note";
import { useConfirm } from "@/components/admin/confirm";
import { Digits, resultPairs } from "@/components/admin/result-summary";
import { Button } from "@/components/ui/button";
import { Flag } from "@/components/ui/flag";
import { useToast } from "@/components/ui/toast";
import type { Fetched } from "@/domain/result-values";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime, formatNumber } from "@/i18n/format";
import { cn } from "@/lib/cn";
import { approvePayoutsAction, withdrawHeldResultAction } from "@/server/actions/admin";

export interface ApprovalRow {
  id: number;
  lotto: string;
  shortName: string;
  flag: string | null;
  format: ResultFormat;
  label: string;
  result: RoundResult;
  heldAt: number;
  bills: number;
  winners: number;
  /** satang */
  payout: number;
  api: Fetched | null;
}

const blocked = (r: ApprovalRow) => !!r.api && (r.api.changed || r.api.canceled);

/** Results the system recorded from the API: members see them, nothing is paid until staff approve. */
export function PayoutApprovals({ rows }: { rows: ApprovalRow[] }) {
  const { lang, t } = useI18n();
  const a = t.admin.ops.results.approval;
  const br = t.admin.ops.results;
  const toast = useToast();
  const ask = useConfirm();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [errors, setErrors] = useState<Record<number, string>>({});
  const approvable = rows.filter((r) => !blocked(r));
  // Rounds that left the list (approved elsewhere) drop out of the selection by themselves.
  const chosen = approvable.filter((r) => picked.has(r.id));
  const allPicked = approvable.length > 0 && chosen.length === approvable.length;
  const baht = (satang: number) => formatBaht(satang, { decimals: "auto" });
  const digits = (r: ApprovalRow) =>
    resultPairs(r.format, { top3: r.result.top3 ?? "", bottom2: r.result.bottom2 ?? "", top4: r.result.top4 ?? "", first6: r.result.first6 ?? "" }, br);

  const toggle = (id: number) =>
    setPicked((all) => {
      const next = new Set(all);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const approve = async (list: ApprovalRow[]) => {
    if (list.length === 0) return;
    const answer = await ask({
      title: fmt(a.confirmApprove, { n: list.length }),
      tone: "danger",
      details: list.map((r): [string, ReactNode] => [
        `${r.shortName} ${r.label}`,
        <span key={r.id} className="flex flex-col gap-0.5">
          {digits(r).map(([label, value]) => (
            <span key={label} className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-xs font-normal text-ink-3">{label}</span>
              <Digits>{value}</Digits>
            </span>
          ))}
          <span className="text-xs font-normal text-ink-2">
            {fmt(t.admin.ops.confirmResult.preview, { winners: formatNumber(r.winners), bills: formatNumber(r.bills), payout: baht(r.payout) })}
          </span>
        </span>,
      ]),
      note: [fmt(a.total, { payout: baht(list.reduce((s, r) => s + r.payout, 0)) }), a.confirmApproveNote].join(" · "),
      confirmLabel: fmt(a.approveN, { n: list.length }),
    });
    if (!answer.ok) return;
    start(async () => {
      const r = await approvePayoutsAction(list.map((x) => x.id));
      if (!r.ok) return void toast.error(r.error);
      setErrors(Object.fromEntries(r.data.errors.map((x) => [x.roundId, x.error])));
      setPicked(new Set());
      if (r.data.errors.length) toast.error(r.message ?? br.someFailed);
      else toast.success(r.message ?? fmt(a.approved, { n: r.data.approved }));
    });
  };

  const withdraw = async (r: ApprovalRow) => {
    const answer = await ask({
      title: fmt(a.confirmWithdraw, { name: `${r.shortName} ${r.label}` }),
      tone: "danger",
      note: a.confirmWithdrawNote,
      confirmLabel: a.withdraw,
    });
    if (!answer.ok) return;
    start(async () => {
      const res = await withdrawHeldResultAction(r.id);
      if (res.ok) toast.success(res.message ?? a.withdrawn);
      else {
        setErrors((all) => ({ ...all, [r.id]: res.error }));
        toast.error(res.error);
      }
    });
  };

  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="payout-approvals" className="rounded-card border border-gold/60 bg-gold/10 p-3">
      <div className="mb-2 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id="payout-approvals" className="text-sm font-semibold text-ink">
            {fmt(a.title, { n: rows.length })}
          </h2>
          <p className="text-xs text-ink-2">{a.hint}</p>
        </div>
        {approvable.length > 1 && (
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={allPicked}
              onChange={() => setPicked(allPicked ? new Set() : new Set(approvable.map((r) => r.id)))}
              className="size-4 accent-[var(--color-brand)]"
            />
            {a.selectAll}
          </label>
        )}
      </div>
      <ul className="flex flex-col gap-3">
        {rows.map((r) => {
          const stop = blocked(r);
          return (
            <li key={r.id} className={cn("rounded-card border bg-surface p-4 shadow-card", errors[r.id] || stop ? "border-danger" : "border-line")}>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="checkbox"
                  checked={picked.has(r.id) && !stop}
                  disabled={stop}
                  onChange={() => toggle(r.id)}
                  aria-label={fmt(a.pick, { name: `${r.lotto} ${r.label}` })}
                  className="size-4 shrink-0 accent-[var(--color-brand)]"
                />
                <Flag code={r.flag} className="size-7 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">
                    <Link href={`/rounds/${r.id}`} className="hover:underline">
                      {r.shortName} <span className="font-normal text-ink-2">{r.label}</span>
                    </Link>
                  </p>
                  <p className="text-xs text-ink-3">
                    {fmt(a.meta, { time: formatDateTime(r.heldAt, lang), bills: formatNumber(r.bills), winners: formatNumber(r.winners), payout: baht(r.payout) })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1">
                  {digits(r).map(([label, value]) => (
                    <span key={label} className="flex flex-col">
                      <span className="text-[11px] text-ink-3">{label}</span>
                      <Digits>{value}</Digits>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="dangerGhost" size="sm" disabled={pending} onClick={() => withdraw(r)}>
                    {a.withdraw}
                  </Button>
                  <Button type="button" size="sm" disabled={pending || stop} onClick={() => approve([r])}>
                    {a.approve}
                  </Button>
                </div>
              </div>
              {stop && r.api && (
                <div className="mt-2 text-sm">
                  {r.api.changed && <ApiChanged api={r.api} />}
                  <p className="font-medium text-danger">{a.apiChanged}</p>
                </div>
              )}
              {errors[r.id] && <p className="mt-2 text-sm text-danger">{errors[r.id]}</p>}
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && (
        <div className="mt-3 flex justify-end">
          <Button type="button" loading={pending} onClick={() => approve(chosen)}>
            {fmt(a.approveN, { n: chosen.length })}
          </Button>
        </div>
      )}
    </section>
  );
}

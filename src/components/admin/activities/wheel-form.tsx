"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActivityCard, Field, box, baht, int, toSatang, useActivitySave } from "@/components/admin/activities/shared";
import { Button } from "@/components/ui/button";
import { CHANCE_TOTAL, returnShare, wheelAverage, type WheelPrize, type WheelSettings } from "@/domain/activities";
import { money } from "@/domain/confirm";
import type { PointRule } from "@/domain/points";
import { fmt } from "@/i18n/format";
import { useI18n } from "@/i18n/client";

const pct = (chance: number) => String(chance / 100);
const toChance = (v: string) => Math.round((Number(v.replace(/[^\d.]/g, "")) || 0) * 100);

export function WheelForm({ initial, pointRule }: { initial: WheelSettings; pointRule: PointRule }) {
  const { t } = useI18n();
  const ac = t.admin.content.activities;
  const onOff = (b: boolean) => (b ? t.common.on : t.common.off);
  const { saved, pending, save } = useActivitySave("wheel", initial);
  const [w, setW] = useState(initial);
  // Text as typed, so "0.5" can be typed; numbers are derived from it.
  const [rows, setRows] = useState(() => initial.prizes.map((p) => ({ amount: baht(p.amount), chance: pct(p.chance) })));
  const prizes: WheelPrize[] = rows.map((r) => ({ amount: toSatang(r.amount), chance: toChance(r.chance) }));
  const total = prizes.reduce((s, p) => s + p.chance, 0);
  const average = wheelAverage(prizes);
  const share = returnShare(average, w.cost, pointRule);
  const submit = () => {
    const next = { ...w, prizes };
    void save(next, [
      { label: `${ac.wheel} · ${ac.enabled}`, before: onOff(saved.enabled), after: onOff(next.enabled) },
      { label: `${ac.wheel} · ${ac.cost}`, before: String(saved.cost), after: String(next.cost) },
      { label: `${ac.wheel} · ${ac.dailyLimit}`, before: String(saved.dailyLimit), after: String(next.dailyLimit) },
      { label: `${ac.wheel} · ${ac.turnover}`, before: String(saved.turnoverX), after: String(next.turnoverX) },
      { label: `${ac.wheel} · ${ac.dailyBudget}`, before: money(saved.dailyBudget), after: money(next.dailyBudget) },
      {
        label: `${ac.wheel} · ${ac.prizes}`,
        before: saved.prizes.map((p) => `${money(p.amount)} ${pct(p.chance)}%`).join(", "),
        after: next.prizes.map((p) => `${money(p.amount)} ${pct(p.chance)}%`).join(", "),
      },
    ], false);
  };

  return (
    <ActivityCard title={ac.wheel} switchLabel={ac.enabled} enabled={w.enabled} onEnabled={(enabled) => setW({ ...w, enabled })} pending={pending} onSave={submit}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label={ac.cost} value={String(w.cost)} onChange={(v) => setW({ ...w, cost: int(v) })} suffix={ac.pointsUnit} />
        <Field label={ac.dailyLimit} value={String(w.dailyLimit)} onChange={(v) => setW({ ...w, dailyLimit: int(v) })} suffix={ac.timesUnit} />
        <Field label={ac.turnover} value={String(w.turnoverX)} onChange={(v) => setW({ ...w, turnoverX: int(v) })} suffix="×" />
        <Field label={ac.dailyBudget} value={baht(w.dailyBudget)} onChange={(v) => setW({ ...w, dailyBudget: toSatang(v) })} suffix="฿" />
      </div>
      <p className="mt-1 text-xs text-ink-3">{ac.zeroHint}</p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              <th className="py-1.5 pr-2 font-medium">{ac.slot}</th>
              <th className="py-1.5 pr-2 font-medium">{ac.amount}</th>
              <th className="py-1.5 pr-2 font-medium">{ac.chance}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="tnum py-1 pr-2 text-ink-3">{i + 1}</td>
                <td className="py-1 pr-2">
                  <input
                    aria-label={`${ac.amount} ${i + 1}`}
                    inputMode="decimal"
                    value={r.amount}
                    onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d.]/g, "") } : x)))}
                    className={`${box} tnum w-32 text-right`}
                  />
                </td>
                <td className="py-1 pr-2">
                  <span className="flex items-center gap-1.5">
                    <input
                      aria-label={`${ac.chance} ${i + 1}`}
                      inputMode="decimal"
                      value={r.chance}
                      onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, chance: e.target.value.replace(/[^\d.]/g, "") } : x)))}
                      className={`${box} tnum w-24 text-right`}
                    />
                    %
                  </span>
                </td>
                <td className="py-1 text-right">
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={fmt(ac.removeSlot, { n: i + 1 })}
                    disabled={rows.length <= 2}
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <Button size="sm" variant="secondary" disabled={rows.length >= 12} onClick={() => setRows([...rows, { amount: "0", chance: "0" }])}>
          <Plus className="size-4" aria-hidden="true" />
          {ac.addSlot}
        </Button>
        <span className={total === CHANCE_TOTAL ? "text-success" : "font-semibold text-danger"}>{fmt(ac.total, { pct: pct(total) })}</span>
      </div>
      <p className="mt-3 rounded-control bg-panel px-3 py-2 text-sm">
        {fmt(ac.average, { amount: money(average) })}
        {share !== null && ` · ${fmt(ac.share, { pct: (share * 100).toFixed(2) })}`}
      </p>
    </ActivityCard>
  );
}

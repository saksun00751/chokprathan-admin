"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ActivityCard, Check, Field, baht, box, int, toSatang, useActivitySave } from "@/components/admin/activities/shared";
import { Button } from "@/components/ui/button";
import { SHOP_MAX_ITEMS, beatsWheel, returnShare, wheelAverage, type ShopItem, type ShopSettings, type WheelSettings } from "@/domain/activities";
import { money } from "@/domain/confirm";
import type { PointRule } from "@/domain/points";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";

const newItemId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.slice(0, 16);

export function ShopForm({ initial, wheel, pointRule }: { initial: ShopSettings; wheel: WheelSettings; pointRule: PointRule }) {
  const { t } = useI18n();
  const ac = t.admin.content.activities;
  const onOff = (b: boolean) => (b ? t.common.on : t.common.off);
  const { saved, pending, save } = useActivitySave("shop", initial);
  const [s, setS] = useState(initial);
  const patch = (i: number, p: Partial<ShopItem>) => setS({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const beating = s.items.map((item, i) => (item.active && beatsWheel(item, wheel) ? i + 1 : 0)).filter(Boolean);

  const describe = (items: ShopItem[]) =>
    items.map((i) => `${i.points} → ${money(i.credit)}${i.perDay ? ` (${i.perDay})` : ""}${i.active ? "" : ` · ${t.common.off}`}`).join(", ") || "-";
  const submit = () => {
    void save(
      s,
      [
        { label: `${ac.shop} · ${ac.enabled}`, before: onOff(saved.enabled), after: onOff(s.enabled) },
        { label: `${ac.shop} · ${ac.shopItems}`, before: describe(saved.items), after: describe(s.items) },
        { label: `${ac.shop} · ${ac.dailyBudget}`, before: money(saved.dailyBudget), after: money(s.dailyBudget) },
        { label: `${ac.shop} · ${ac.shopPerMember}`, before: String(saved.perMemberDaily), after: String(s.perMemberDaily) },
        { label: `${ac.shop} · ${ac.turnover}`, before: String(saved.turnoverX), after: String(s.turnoverX) },
        { label: `${ac.shop} · ${ac.shopRequire}`, before: onOff(saved.requireDeposit), after: onOff(s.requireDeposit) },
        { label: `${ac.shop} · ${ac.withinDays}`, before: String(saved.withinDays), after: String(s.withinDays) },
        { label: `${ac.shop} · ${ac.minDeposit}`, before: money(saved.minDeposit), after: money(s.minDeposit) },
      ],
      saved.requireDeposit && !s.requireDeposit,
    );
  };

  return (
    <ActivityCard title={ac.shop} switchLabel={ac.enabled} enabled={s.enabled} onEnabled={(enabled) => setS({ ...s, enabled })} pending={pending} onSave={submit}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs text-ink-3">
              {[ac.pointsUnit, ac.shopCredit, ac.shopPerDay, ac.shopRate, ac.shopShare, ac.shopActive].map((h) => (
                <th key={h} className="py-1.5 pr-2 font-medium">
                  {h}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {s.items.map((item, i) => {
              const share = returnShare(item.credit, item.points, pointRule);
              const input = (label: string, value: string, set: (v: string) => void, width: string) => (
                <td className="py-1 pr-2">
                  <input aria-label={`${label} ${i + 1}`} inputMode="decimal" value={value} onChange={(e) => set(e.target.value)} className={`${box} tnum ${width} text-right`} />
                </td>
              );
              return (
                <tr key={item.id} className="border-t border-line">
                  {input(ac.pointsUnit, String(item.points), (v) => patch(i, { points: int(v) }), "w-24")}
                  {input(ac.shopCredit, baht(item.credit), (v) => patch(i, { credit: toSatang(v) }), "w-28")}
                  {input(ac.shopPerDay, String(item.perDay), (v) => patch(i, { perDay: int(v) }), "w-24")}
                  <td className="tnum py-1 pr-2 text-ink-2">{item.points > 0 ? money(Math.round(item.credit / item.points)) : "-"}</td>
                  <td className="tnum py-1 pr-2 text-ink-2">{share === null ? "-" : `${(share * 100).toFixed(2)}%`}</td>
                  <td className="py-1 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`${ac.shopActive} ${i + 1}`}
                      checked={item.active}
                      onChange={(e) => patch(i, { active: e.target.checked })}
                      className="size-4 accent-[var(--color-brand)]"
                    />
                  </td>
                  <td className="py-1 text-right">
                    <Button size="iconSm" variant="ghost" aria-label={fmt(ac.shopRemove, { n: i + 1 })} onClick={() => setS({ ...s, items: s.items.filter((_, j) => j !== i) })}>
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {beating.length > 0 && wheel.cost > 0 && (
        <p className="mt-3 rounded-control border border-warning bg-warning-soft px-3 py-2 text-sm">
          {fmt(ac.shopBeats, { list: beating.join(", "), amount: money(Math.round(wheelAverage(wheel.prizes) / wheel.cost)) })}
        </p>
      )}
      <div className="mt-3">
        <Button
          size="sm"
          variant="secondary"
          disabled={s.items.length >= SHOP_MAX_ITEMS}
          onClick={() => setS({ ...s, items: [...s.items, { id: newItemId(), points: 100, credit: 50_00, perDay: 0, active: true }] })}
        >
          <Plus className="size-4" aria-hidden="true" />
          {ac.shopAdd}
        </Button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Field label={ac.dailyBudget} value={baht(s.dailyBudget)} onChange={(v) => setS({ ...s, dailyBudget: toSatang(v) })} suffix="฿" />
        <Field label={ac.shopPerMember} value={String(s.perMemberDaily)} onChange={(v) => setS({ ...s, perMemberDaily: int(v) })} suffix={ac.timesUnit} />
        <Field label={ac.turnover} value={String(s.turnoverX)} onChange={(v) => setS({ ...s, turnoverX: int(v) })} suffix="×" />
      </div>
      <p className="mt-1 text-xs text-ink-3">{ac.zeroHint}</p>
      <div className="mt-4">
        <Check label={ac.shopRequire} checked={s.requireDeposit} onChange={(requireDeposit) => setS({ ...s, requireDeposit })} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label={ac.withinDays} value={String(s.withinDays)} onChange={(v) => setS({ ...s, withinDays: int(v) })} disabled={!s.requireDeposit} />
        <Field label={ac.minDeposit} value={baht(s.minDeposit)} onChange={(v) => setS({ ...s, minDeposit: toSatang(v) })} suffix="฿" disabled={!s.requireDeposit} />
      </div>
      <p className="mt-1 text-xs text-ink-3">{ac.shopHint}</p>
    </ActivityCard>
  );
}

"use client";

import { useState } from "react";
import { ActivityCard, Field, baht, int, toSatang, useActivitySave } from "@/components/admin/activities/shared";
import { checkinEstimate, type CheckinSettings, type WheelSettings } from "@/domain/activities";
import { money } from "@/domain/confirm";
import { fmt } from "@/i18n/format";
import { useI18n } from "@/i18n/client";

export function CheckinForm({ initial, wheel }: { initial: CheckinSettings; wheel: WheelSettings }) {
  const { t } = useI18n();
  const ac = t.admin.content.activities;
  const onOff = (b: boolean) => (b ? t.common.on : t.common.off);
  const { saved, pending, save } = useActivitySave("checkin", initial);
  const [c, setC] = useState(initial);
  const estimate = checkinEstimate(c, wheel);
  const submit = () => {
    void save(c, [
      { label: `${ac.checkin} · ${ac.enabled}`, before: onOff(saved.enabled), after: onOff(c.enabled) },
      { label: `${ac.checkin} · ${ac.pointsUnit}`, before: saved.rewards.join(", "), after: c.rewards.join(", ") },
      { label: `${ac.checkin} · ${ac.requireDeposit}`, before: onOff(saved.requireDeposit), after: onOff(c.requireDeposit) },
      { label: `${ac.checkin} · ${ac.withinDays}`, before: String(saved.withinDays), after: String(c.withinDays) },
      { label: `${ac.checkin} · ${ac.minDeposit}`, before: money(saved.minDeposit), after: money(c.minDeposit) },
    ], saved.requireDeposit && !c.requireDeposit);
  };

  return (
    <ActivityCard title={ac.checkin} switchLabel={ac.enabled} enabled={c.enabled} onEnabled={(enabled) => setC({ ...c, enabled })} pending={pending} onSave={submit}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {c.rewards.map((p, i) => (
          <Field
            key={i}
            label={fmt(ac.checkinDay, { n: i + 1 })}
            value={String(p)}
            onChange={(v) => setC({ ...c, rewards: c.rewards.map((x, j) => (j === i ? int(v) : x)) })}
          />
        ))}
      </div>
      <label className="mt-4 inline-flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={c.requireDeposit}
          onChange={(e) => setC({ ...c, requireDeposit: e.target.checked })}
          className="size-4 accent-[var(--color-brand)]"
        />
        {ac.requireDeposit}
      </label>
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label={ac.withinDays} value={String(c.withinDays)} onChange={(v) => setC({ ...c, withinDays: int(v) })} disabled={!c.requireDeposit} />
        <Field
          label={ac.minDeposit}
          value={baht(c.minDeposit)}
          onChange={(v) => setC({ ...c, minDeposit: toSatang(v) })}
          suffix="฿"
          disabled={!c.requireDeposit}
        />
      </div>
      {c.requireDeposit ? (
        <p className="mt-1 text-xs text-ink-3">{ac.checkinHint}</p>
      ) : (
        <p className="mt-2 rounded-control border border-warning bg-warning-soft px-3 py-2 text-sm">{ac.noDepositWarning}</p>
      )}
      <p className="mt-3 rounded-control bg-panel px-3 py-2 text-sm">
        {fmt(ac.checkinEstimate, { points: estimate.points, credit: money(estimate.credit) })}
        {estimate.share !== null && ` · ${fmt(ac.checkinShare, { pct: (estimate.share * 100).toFixed(2) })}`}
      </p>
    </ActivityCard>
  );
}

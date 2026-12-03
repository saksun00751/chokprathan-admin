"use client";

import { useState } from "react";
import { ActivityCard, Field, baht, int, toSatang, useActivitySave } from "@/components/admin/activities/shared";
import { returnShare, type GuessSettings } from "@/domain/activities";
import { money } from "@/domain/confirm";
import type { PointRule } from "@/domain/points";
import { fmt } from "@/i18n/format";
import { useI18n } from "@/i18n/client";

export function GuessForm({ initial, pointRule, lottos }: { initial: GuessSettings; pointRule: PointRule; lottos: { id: number; name: string; enabled: boolean }[] }) {
  const { t } = useI18n();
  const ac = t.admin.content.activities;
  const onOff = (b: boolean) => (b ? t.common.on : t.common.off);
  const { saved, pending, save } = useActivitySave("guess", initial);
  const [g, setG] = useState(initial);
  const guessShare = returnShare(Math.round(g.prize / 100), g.cost, pointRule);
  const submit = () => {
    void save(g, [
      { label: `${ac.guess} · ${ac.enabled}`, before: onOff(saved.enabled), after: onOff(g.enabled) },
      { label: `${ac.guess} · ${ac.cost}`, before: String(saved.cost), after: String(g.cost) },
      { label: `${ac.guess} · ${ac.prize}`, before: money(saved.prize), after: money(g.prize) },
      { label: `${ac.guess} · ${ac.maxPerRound}`, before: String(saved.maxPerRound), after: String(g.maxPerRound) },
      { label: `${ac.guess} · ${ac.roundBudget}`, before: money(saved.roundBudget), after: money(g.roundBudget) },
      { label: `${ac.guess} · ${ac.turnover}`, before: String(saved.turnoverX), after: String(g.turnoverX) },
      {
        label: `${ac.guess} · ${ac.lottos}`,
        before: saved.lottoIds.map((id) => lottos.find((l) => l.id === id)?.name ?? id).join(", ") || "-",
        after: g.lottoIds.map((id) => lottos.find((l) => l.id === id)?.name ?? id).join(", ") || "-",
      },
    ], false);
  };

  return (
    <ActivityCard title={ac.guess} switchLabel={ac.enabled} enabled={g.enabled} onEnabled={(enabled) => setG({ ...g, enabled })} pending={pending} onSave={submit}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Field label={ac.cost} value={String(g.cost)} onChange={(v) => setG({ ...g, cost: int(v) })} suffix={ac.pointsUnit} />
        <Field label={ac.prize} value={baht(g.prize)} onChange={(v) => setG({ ...g, prize: toSatang(v) })} suffix="฿" />
        <Field label={ac.maxPerRound} value={String(g.maxPerRound)} onChange={(v) => setG({ ...g, maxPerRound: int(v) })} />
        <Field label={ac.roundBudget} value={baht(g.roundBudget)} onChange={(v) => setG({ ...g, roundBudget: toSatang(v) })} suffix="฿" />
        <Field label={ac.turnover} value={String(g.turnoverX)} onChange={(v) => setG({ ...g, turnoverX: int(v) })} suffix="×" />
      </div>
      <p className="mt-1 text-xs text-ink-3">{ac.budgetHint}</p>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium">{ac.lottos}</legend>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {lottos.map((l) => (
            <label key={l.id} className="inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={g.lottoIds.includes(l.id)}
                onChange={(e) => setG({ ...g, lottoIds: e.target.checked ? [...g.lottoIds, l.id] : g.lottoIds.filter((x) => x !== l.id) })}
                className="size-4 accent-[var(--color-brand)]"
              />
              <span className={l.enabled ? "" : "text-ink-3"}>{l.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 rounded-control bg-panel px-3 py-2 text-sm">
        {fmt(ac.guessAverage, { amount: money(Math.round(g.prize / 100)) })}
        {guessShare !== null && ` · ${fmt(ac.share, { pct: (guessShare * 100).toFixed(2) })}`}
      </p>
    </ActivityCard>
  );
}

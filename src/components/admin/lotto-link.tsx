"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { apiBoxes, clockGap, mayLink, type ApiEntry } from "@/domain/lotto-api";
import { drawClock } from "@/domain/draw-time";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { loadApiEntriesAction, saveLottoLinkAction } from "@/server/actions/admin";
import type { Lotto } from "@/server/services/lottos";

export interface LottoLinkInfo {
  lottoId: number;
  /** the lottery's name, to say who else uses a code */
  name: string;
  slug: string;
  dayOffset: number;
  enabled: boolean;
}

/** Minutes between the API's time and ours before staff are told to look again. */
const TIME_GAP = 30;
const squash = (v: string) => v.replace(/\s/g, "");

/** Which result-API entry this lottery reads. Nothing is linked until staff pick it and save. */
export function LottoLink({ lotto, links }: { lotto: Lotto; links: LottoLinkInfo[] }) {
  const a = useI18n().t.admin.ops.lottos.api;
  const toast = useToast();
  const ask = useConfirm();
  const [pending, start] = useTransition();
  const saved = links.find((l) => l.lottoId === lotto.id);
  const [loaded, setLoaded] = useState<{ date: string; entries: ApiEntry[] } | null>(null);
  const [slug, setSlug] = useState(saved?.slug ?? "");
  const [dayOffset, setDayOffset] = useState(saved?.dayOffset ?? 0);
  const [enabled, setEnabled] = useState(saved ? saved.enabled : true);

  const status = !saved ? a.unlinked : fmt(saved.enabled ? a.linked : a.linkedOff, { slug: saved.slug });
  const may = mayLink(lotto.format, lotto.schedule.kind);
  const entry = loaded?.entries.find((e) => e.slug === slug);
  const boxes = entry?.result && !entry.result.canceled ? apiBoxes(lotto.format, entry.result.number, entry.result.under) : null;
  const ours = drawClock(lotto.schedule, lotto.resultDelayMin)?.time;
  const gap = entry && ours ? clockGap(entry.time, ours) : null;
  const others = links.filter((l) => l.lottoId !== lotto.id && l.enabled && l.slug === slug);

  const open = () =>
    start(async () => {
      const r = await loadApiEntriesAction();
      if (!r.ok) return void toast.error(r.error);
      setLoaded(r.data);
      // Suggested by the Thai name, never saved by itself. The API calls the government lottery "goverment" (its spelling).
      const suggested = (e: ApiEntry) => (lotto.format === "thai_gov" ? e.slug === "goverment" : squash(e.th) === squash(lotto.name));
      if (!saved) setSlug((now) => now || r.data.entries.find(suggested)?.slug || "");
    });

  const save = async () => {
    const answer = await ask({
      title: a.confirmTitle,
      details: [
        [lotto.shortName, enabled ? fmt(a.linked, { slug }) : fmt(a.linkedOff, { slug })],
        [a.dayOffset, dayOffset === 0 ? a.sameDay : a.dayBefore],
      ],
      note: enabled ? a.check : undefined,
    });
    if (!answer.ok) return;
    start(async () => {
      const r = await saveLottoLinkAction(lotto.id, { slug, dayOffset, enabled });
      if (r.ok) toast.success(r.message ?? a.saved);
      else toast.error(r.error);
    });
  };

  return (
    <section aria-label={a.title} className="flex flex-col gap-3 border-t border-line p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">{a.title}</span> <span className="text-ink-2">{status}</span>
        </p>
        {/* A lottery that can no longer be filled may still be switched off. */}
        {!loaded && (may || saved) && (
          <Button type="button" variant="secondary" loading={pending} onClick={open}>
            {a.open}
          </Button>
        )}
      </div>
      {!may && <p className="text-xs text-ink-3">{a.notEligible}</p>}
      {loaded && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-ink-3">{a.entry}</span>
              <Select value={slug} onChange={(e) => setSlug(e.target.value)}>
                <option value="">{a.choose}</option>
                {slug && !entry && <option value={slug}>{slug}</option>}
                {loaded.entries.map((e) => (
                  <option key={e.slug} value={e.slug}>
                    {e.th} · {e.slug} · {e.time}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-ink-3">{a.dayOffset}</span>
              <Select value={String(dayOffset)} onChange={(e) => setDayOffset(Number(e.target.value))}>
                <option value="0">{a.sameDay}</option>
                <option value="-1">{a.dayBefore}</option>
              </Select>
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
            {a.enabled}
          </label>
          {entry && (
            <div className="tnum rounded-control bg-panel px-3 py-2.5 text-sm">
              {entry.result ? (
                entry.result.canceled ? (
                  <p>{fmt(a.sampleCanceled, { date: loaded.date })}</p>
                ) : (
                  <>
                    <p>{fmt(a.sample, { date: loaded.date, number: entry.result.number, under: entry.result.under })}</p>
                    {boxes ? (
                      <p className="font-semibold">{"top4" in boxes ? fmt(a.fillsLaos, boxes) : "first6" in boxes ? fmt(a.fillsGov, boxes) : fmt(a.fills, boxes)}</p>
                    ) : (
                      lotto.format === "laos4" && <p className="font-semibold text-danger">{a.laosMismatch}</p>
                    )}
                  </>
                )
              ) : (
                <p>{fmt(a.sampleNone, { date: loaded.date })}</p>
              )}
            </div>
          )}
          {gap !== null && gap > TIME_GAP && <p className="text-sm text-danger">{fmt(a.timeGap, { api: entry!.time, ours: ours! })}</p>}
          {others.length > 0 && <p className="text-sm text-danger">{fmt(a.shared, { names: others.map((o) => o.name).join(", ") })}</p>}
          {slug && !entry && <p className="text-sm text-danger">{a.missing}</p>}
          <p className="text-xs text-ink-3">{a.check}</p>
          <Button type="button" className="self-start" loading={pending} disabled={!slug || (enabled && !may)} onClick={save}>
            {a.save}
          </Button>
        </>
      )}
    </section>
  );
}

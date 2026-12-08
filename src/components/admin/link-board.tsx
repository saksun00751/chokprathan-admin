"use client";

import { Search } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Flag } from "@/components/ui/flag";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { drawClock } from "@/domain/draw-time";
import { LINK_STATES, linkState, type LinkState } from "@/domain/link-board";
import { clockGap, type ApiEntry } from "@/domain/lotto-api";
import { matchesLotto } from "@/domain/new-lotto";
import { useI18n } from "@/i18n/client";
import { fmt, formatDate } from "@/i18n/format";
import { lottoName } from "@/i18n/labels";
import { cn } from "@/lib/cn";
import { loadApiEntriesAction } from "@/server/actions/admin";
import type { Lotto } from "@/server/services/lottos";
import { LottoLink, type LottoLinkInfo } from "./lotto-link";

export interface LatestInfo { lottoId: number; dayKey: string; number: string | null; under: string | null; canceled: boolean; fetchedAt: number }

/** Minutes between the API's time and ours before staff are told to look again (as on the link form). */
const TIME_GAP = 30;

/** Every lottery by where it stands with the result API. The API is only called when staff ask for its names. */
export function LinkBoard({ lottos, links, latest }: { lottos: Lotto[]; links: LottoLinkInfo[]; latest: LatestInfo[] }) {
  const { lang, t } = useI18n();
  const b = t.admin.ops.lottoLinks;
  const toast = useToast();
  const [tab, setTab] = useState<LinkState>("linked");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [entries, setEntries] = useState<Map<string, ApiEntry> | null>(null);
  const [pending, start] = useTransition();

  const linkOf = new Map(links.map((l) => [l.lottoId, l]));
  const latestOf = new Map(latest.map((f) => [f.lottoId, f]));
  const rows = lottos.map((l) => ({ lotto: l, link: linkOf.get(l.id), state: linkState(l, linkOf.get(l.id)) }));
  const count = (s: LinkState) => rows.filter((r) => r.state === s).length;
  const shown = rows.filter((r) => r.state === tab && (matchesLotto(r.lotto, query) || (r.link?.slug.includes(query.trim().toLowerCase()) ?? false)));

  const loadNames = () =>
    start(async () => {
      const r = await loadApiEntriesAction();
      if (!r.ok) return void toast.error(r.error);
      setEntries(new Map(r.data.entries.map((e) => [e.slug, e])));
    });

  const why = (l: Lotto) => (l.autoResult && l.group === "yiki" ? b.why.selfDrawn : b.why.interval);
  const dateOf = (dayKey: string) => formatDate(Date.parse(`${dayKey}T12:00:00+07:00`), lang);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <Input type="search" aria-label={b.search} placeholder={b.search} value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
        {!entries && (
          <Button type="button" variant="secondary" loading={pending} onClick={loadNames}>
            {b.loadNames}
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-2 text-sm" role="group" aria-label={b.title}>
        {LINK_STATES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={tab === s}
            onClick={() => setTab(s)}
            className={cn("h-9 rounded-full px-3.5 font-medium", tab === s ? "bg-ink text-white" : "bg-surface text-ink-2 shadow-card")}
          >
            {b.tabs[s]} <span className="tnum">{count(s)}</span>
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <EmptyState title={b.empty} />
      ) : (
        <ul className="flex flex-col gap-2">
          {shown.map(({ lotto: l, link, state }) => {
            const ours = drawClock(l.schedule, l.resultDelayMin)?.time;
            const entry = link && entries?.get(link.slug);
            const gap = entry && ours ? clockGap(entry.time, ours) : null;
            const f = latestOf.get(l.id);
            return (
              <li key={l.id} className="rounded-card border border-line bg-surface shadow-card">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Flag code={l.flag} className="size-7" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {lottoName(l, lang, t)} {!l.enabled && <Badge tone="outline">{b.lottoOff}</Badge>}
                    </p>
                    <p className="text-xs text-ink-3">{ours ? fmt(b.ourDraw, { time: ours }) : l.slug}</p>
                  </div>
                  <div className="flex min-w-0 flex-col items-end gap-0.5 text-right text-sm">
                    {link ? (
                      <>
                        <p className="tnum font-medium">
                          {link.slug} · <span className="text-ink-2">{link.dayOffset === 0 ? b.sameDay : b.dayBefore}</span>
                        </p>
                        {entries && <p className={cn("text-xs", entry ? "text-ink-2" : "text-danger")}>{entry ? fmt(b.apiName, { th: entry.th, time: entry.time }) : b.notInApi}</p>}
                        {gap !== null && gap > TIME_GAP && <p className="text-xs text-danger">{b.timeGap}</p>}
                        <p className="tnum text-xs text-ink-3">
                          {!f
                            ? b.latestNone
                            : f.canceled
                              ? fmt(b.latestCanceled, { date: dateOf(f.dayKey) })
                              : fmt(b.latest, { date: dateOf(f.dayKey), number: f.number ?? "-", under: f.under ?? "-" })}
                        </p>
                      </>
                    ) : state === "notLinkable" ? (
                      <p className="text-xs text-ink-3">{why(l)}</p>
                    ) : null}
                  </div>
                  {state !== "notLinkable" && (
                    <Button type="button" variant={open === l.id ? "ghost" : "secondary"} aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
                      {open === l.id ? b.hide : b.setUp}
                    </Button>
                  )}
                </div>
                {/* Mounted for the open row only: each form keeps its own API answer. */}
                {open === l.id && <LottoLink lotto={l} links={links} />}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

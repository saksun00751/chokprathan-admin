"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { GameLogoBulk } from "@/components/admin/game-logo-bulk";
import { GameImageCell, GameSwitch } from "@/components/admin/games-admin";
import { Table, Td, Th } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { filterProducts, NO_FILTER, shownGroup, STATUS_FILTERS, type AdminProduct, type ProductFilter, type StatusFilter } from "@/domain/game-admin";
import { GAME_GROUPS, type GameGroup } from "@/domain/game-products";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { setGameProductsAction } from "@/server/actions/admin";

/** Names listed in the confirmation before the rest is only counted. */
const NAMED = 10;
const FIELD = "h-11 rounded-control border border-line-strong bg-surface px-3 text-sm";
const CHECK = "size-5 accent-[var(--color-brand)] disabled:opacity-40";

/** Every provider in one list: filter it, tick some, and switch them together. */
export function GameTable({ products, groups, logos, icons }: { products: AdminProduct[]; groups: Record<GameGroup, string>; logos: boolean; icons: boolean }) {
  const { t } = useI18n();
  const ga = t.admin.content.games;
  const k = t.admin.shell.confirm;
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState<ProductFilter>(NO_FILTER);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());

  const shown = filterProducts(products, filter);
  const tickable = shown.filter((p) => p.available);
  // Only what is ticked and on screen is acted on: a filter never leaves hidden rows in the order.
  const chosen = tickable.filter((p) => ticked.has(p.id));
  const all = tickable.length > 0 && chosen.length === tickable.length;
  const set = (patch: Partial<ProductFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const tick = (ids: string[], on: boolean) =>
    setTicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const switchChosen = async (enabled: boolean) => {
    const changing = chosen.filter((p) => p.enabled !== enabled);
    if (changing.length === 0) return toast.success(ga.nothingToChange);
    const names = changing.slice(0, NAMED).map((p) => p.name).join(", ");
    const rest = changing.length - NAMED;
    const answer = await ask({
      title: fmt(enabled ? ga.confirmOnMany : ga.confirmOffMany, { n: changing.length }),
      tone: enabled ? "default" : "danger",
      details: [
        [ga.countCol, changing.length],
        [ga.productCol, rest > 0 ? `${names} ${fmt(ga.andMore, { n: rest })}` : names],
      ],
      note: enabled ? undefined : k.gameOffNote,
      confirmLabel: enabled ? ga.turnOn : ga.turnOff,
    });
    if (!answer.ok) return;
    start(async () => {
      const r = await setGameProductsAction(changing.map((p) => p.id), enabled);
      if (!r.ok) return toast.error(r.error);
      setTicked(new Set());
      toast.success(r.message ?? ga.sync);
    });
  };

  const statusName: Record<StatusFilter, string> = { on: ga.on, off: ga.off, nologo: ga.statusNoLogo, noicon: ga.statusNoIcon, unavailable: ga.notOffered };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filter.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder={ga.filterSearch}
          aria-label={ga.filterSearch}
          className={`${FIELD} w-full sm:w-64`}
        />
        <select aria-label={ga.group} value={filter.group} onChange={(e) => set({ group: e.target.value as GameGroup | "" })} className={FIELD}>
          <option value="">{ga.allGroups}</option>
          {GAME_GROUPS.map((g) => (
            <option key={g} value={g}>
              {groups[g]}
            </option>
          ))}
        </select>
        <select aria-label={ga.state} value={filter.status} onChange={(e) => set({ status: e.target.value as StatusFilter | "" })} className={FIELD}>
          <option value="">{ga.allStatuses}</option>
          {STATUS_FILTERS.filter((s) => (logos || s !== "nologo") && (icons || s !== "noicon")).map((s) => (
            <option key={s} value={s}>
              {statusName[s]}
            </option>
          ))}
        </select>
        <span className="text-sm text-ink-3" aria-live="polite">
          {fmt(ga.filterCount, { shown: shown.length, total: products.length })}
        </span>
        {logos && (
          <span className="flex flex-wrap gap-2 sm:ml-auto">
            <GameLogoBulk products={products} picture="logo" />
            {icons && <GameLogoBulk products={products} picture="icon" />}
          </span>
        )}
      </div>
      <p className="text-xs text-ink-3">{logos ? ga.logoHint : ga.logoNotReady}</p>
      {logos && <p className="-mt-2 text-xs text-ink-3">{icons ? ga.iconHint : ga.iconNotReady}</p>}

      {/* Below the page header (h-14) on wide screens; on phones the header is taller, so it scrolls away. */}
      <div className="z-20 flex flex-wrap items-center gap-2 rounded-card bg-ink px-4 py-2.5 text-white lg:sticky lg:top-14">
        <span className="mr-auto text-sm font-semibold">{chosen.length > 0 ? fmt(ga.selected, { n: chosen.length }) : ga.selectHint}</span>
        <Button variant="onDeep" size="sm" disabled={chosen.length === 0 || pending} onClick={() => switchChosen(true)}>
          {ga.enableSelected}
        </Button>
        <Button variant="onDeep" size="sm" disabled={chosen.length === 0 || pending} onClick={() => switchChosen(false)}>
          {ga.disableSelected}
        </Button>
        <Button variant="onDeepGhost" size="sm" disabled={ticked.size === 0 || pending} onClick={() => setTicked(new Set())}>
          {ga.clearSelection}
        </Button>
      </div>

      <Table minWidth={icons ? 880 : logos ? 760 : 620}>
        <thead>
          <tr>
            <Th align="center">
              <input
                type="checkbox"
                aria-label={ga.selectAll}
                checked={all}
                disabled={tickable.length === 0}
                onChange={() => tick(tickable.map((p) => p.id), !all)}
                className={CHECK}
              />
            </Th>
            {logos && <Th>{ga.logoCol}</Th>}
            {icons && <Th>{ga.iconCol}</Th>}
            <Th>{ga.productCol}</Th>
            <Th>{ga.group}</Th>
            <Th align="right">{ga.gamesCol}</Th>
            <Th>{ga.state}</Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {shown.map((p) => (
            <tr key={p.id} className={ticked.has(p.id) && p.available ? "bg-brand-soft" : undefined}>
              <Td align="center">
                <input
                  type="checkbox"
                  aria-label={fmt(ga.selectOne, { name: p.name })}
                  checked={p.available && ticked.has(p.id)}
                  disabled={!p.available}
                  onChange={(e) => tick([p.id], e.target.checked)}
                  className={CHECK}
                />
              </Td>
              {logos && (
                <Td>
                  <GameImageCell picture="logo" id={p.id} name={p.name} file={p.logo} />
                </Td>
              )}
              {icons && (
                <Td>
                  <GameImageCell picture="icon" id={p.id} name={p.name} file={p.icon} />
                </Td>
              )}
              <Td>
                <span className="block font-medium">{p.name}</span>
                <span className="block font-mono text-[11px] text-ink-3">{p.id}</span>
              </Td>
              <Td className="whitespace-nowrap">{groups[shownGroup(p.group)]}</Td>
              <Td align="right" className="tnum">
                {p.games.toLocaleString("en-US")}
              </Td>
              <Td>{p.available ? <GameSwitch product={p} /> : <Badge tone="outline">{ga.notOffered}</Badge>}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {shown.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-card border border-line bg-surface px-4 py-8 text-sm text-ink-3">
          {ga.noMatch}
          <Button variant="secondary" size="sm" onClick={() => setFilter(NO_FILTER)}>
            {ga.clearFilters}
          </Button>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import type { ActivitySettings } from "@/domain/activities";
import type { ActivityKind } from "@/domain/activity-input";
import { changedRows } from "@/domain/confirm";
import { useI18n } from "@/i18n/client";
import { saveActivityAction } from "@/server/actions/admin";

/** What the activity settings forms share: their inputs, and saving one activity after a confirmation. */

export const box = "h-10 rounded-control border border-line-strong bg-surface px-3";
export const baht = (satang: number) => String(satang / 100);
export const toSatang = (v: string) => Math.round((Number(v.replace(/[^\d.]/g, "")) || 0) * 100);
export const int = (v: string) => Math.round(Number(v.replace(/[^\d]/g, "")) || 0);

export function Field({
  label,
  value,
  onChange,
  suffix,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  disabled?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-xs text-ink-3">{label}</span>
      <span className="flex items-center gap-2">
        <input
          inputMode="decimal"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className={`${box} tnum w-full text-right disabled:opacity-50`}
        />
        {suffix && <span className="shrink-0 text-xs text-ink-3">{suffix}</span>}
      </span>
    </label>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm font-medium">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
      {label}
    </label>
  );
}

export type Row = { label: string; before: string; after: string };

/** One activity's save: lists what changed, asks, and remembers what is saved now. */
export function useActivitySave<K extends ActivityKind>(kind: K, initial: ActivitySettings[K]) {
  const { t } = useI18n();
  const k = t.admin.shell.confirm;
  const ask = useConfirm();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(initial);
  const save = async (next: ActivitySettings[K], rows: Row[], danger: boolean) => {
    const changed = changedRows<string>(rows);
    if (changed.length === 0) {
      toast.info(k.noChanges);
      return;
    }
    const answer = await ask({
      title: k.saveActivities,
      tone: danger || (!saved.enabled && next.enabled) ? "danger" : "default",
      details: changed.map((r): [string, string] => [r.label, `${r.before} → ${r.after}`]),
      note: k.saveActivitiesNote,
    });
    if (!answer.ok) return;
    start(async () => {
      const r = await saveActivityAction(kind, next);
      if (r.ok) {
        toast.success(r.message ?? t.admin.content.done);
        setSaved(next);
      } else toast.error(r.error);
    });
  };
  return { saved, pending, save };
}

/** One activity's card: its switch, its fields, and its own save button. */
export function ActivityCard({
  title,
  switchLabel,
  enabled,
  onEnabled,
  pending,
  onSave,
  children,
}: {
  title: string;
  switchLabel: string;
  enabled: boolean;
  onEnabled: (v: boolean) => void;
  pending: boolean;
  onSave: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <section aria-label={title} className="rounded-card border border-line bg-surface p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        <Check label={switchLabel} checked={enabled} onChange={onEnabled} />
      </div>
      {children}
      <div className="mt-4 flex justify-end border-t border-line pt-4">
        <Button loading={pending} onClick={onSave}>
          {t.admin.content.activities.save} · {title}
        </Button>
      </div>
    </section>
  );
}

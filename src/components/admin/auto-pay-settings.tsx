"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime, formatNumber } from "@/i18n/format";
import { saveAutoPayAction, sendTestLineAlertAction } from "@/server/actions/admin";

export interface LineAlertsInfo { configured: boolean; recipients: number; last: { at: number; error: string | null } | null }

/** The one switch for results from the API, whether staff approve each payout, and the payout ceiling. */
export function AutoPaySettings({ value, lineAlerts }: { value: { enabled: boolean; maxBaht: number; approve: boolean }; lineAlerts: LineAlertsInfo }) {
  const { lang, t } = useI18n();
  const a = t.admin.ops.lottoLinks.autoPay;
  const la = t.admin.ops.lottoLinks.lineAlerts;
  const [testing, startTest] = useTransition();
  const sendTest = () =>
    startTest(async () => {
      const r = await sendTestLineAlertAction();
      if (r.ok) toast.success(r.message ?? la.testSent);
      else toast.error(r.error);
    });
  const toast = useToast();
  const ask = useConfirm();
  const [pending, start] = useTransition();
  const [enabled, setEnabled] = useState(value.enabled);
  const [approve, setApprove] = useState(value.approve);
  const [max, setMax] = useState(value.maxBaht > 0 ? String(value.maxBaht) : "");
  const maxBaht = Number(max || 0);
  const changed = enabled !== value.enabled || approve !== value.approve || maxBaht !== value.maxBaht;
  // Paying at once with nobody in between is the step that moves money: worth a red confirmation.
  const riskier = enabled && !approve && (!value.enabled || value.approve);

  const save = async () => {
    const answer = await ask({
      title: a.confirmTitle,
      tone: riskier ? "danger" : undefined,
      details: [
        [a.enabled, enabled ? a.on : a.off],
        [a.payMode, approve ? a.payModeApprove : a.payModeAuto],
        [a.max, approve ? "—" : maxBaht > 0 ? fmt(a.maxValue, { baht: formatNumber(maxBaht) }) : a.noMax],
      ],
      note: [enabled && !value.enabled && a.turnOnNote, value.approve && !approve && a.approveOffNote].filter(Boolean).join(" · ") || undefined,
    });
    if (!answer.ok) return;
    start(async () => {
      const r = await saveAutoPayAction({ enabled, maxBaht, approve });
      if (r.ok) toast.success(r.message ?? a.saved);
      else toast.error(r.error);
    });
  };

  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{a.title}</h2>
          <p className={value.enabled ? "text-sm text-ink-2" : "text-sm font-medium text-danger"}>
            {!value.enabled ? a.pausedHint : value.approve ? a.approveRunningHint : a.runningHint}
          </p>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
          {a.enabled}
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand)]" />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{a.approve}</span>
          <span className="text-xs text-ink-3">{a.approveHint}</span>
        </span>
      </label>
      <label className="flex max-w-sm flex-col gap-1 text-sm">
        <span className="font-medium">{a.max}</span>
        <Input inputMode="numeric" value={max} disabled={approve} placeholder={a.noMax} onChange={(e) => setMax(e.target.value.replace(/\D/g, "").slice(0, 10))} />
        <span className="text-xs text-ink-3">{a.maxHint}</span>
      </label>
      <Button type="button" className="self-start" loading={pending} disabled={!changed} onClick={save}>
        {a.save}
      </Button>
      <div className="flex flex-wrap items-start gap-3 border-t border-line pt-4">
        <div className="min-w-0 flex-1 text-sm">
          <h3 className="font-semibold">{la.title}</h3>
          <p className="text-ink-2">{lineAlerts.configured ? fmt(la.on, { n: formatNumber(lineAlerts.recipients) }) : la.off}</p>
          {lineAlerts.last && (
            <p className={lineAlerts.last.error ? "text-xs text-danger" : "text-xs text-ink-3"}>
              {lineAlerts.last.error
                ? fmt(la.lastError, { time: formatDateTime(lineAlerts.last.at, lang), error: lineAlerts.last.error })
                : fmt(la.lastOk, { time: formatDateTime(lineAlerts.last.at, lang) })}
            </p>
          )}
        </div>
        {lineAlerts.configured && (
          <Button type="button" variant="secondary" loading={testing} onClick={sendTest}>
            {la.test}
          </Button>
        )}
      </div>
    </Card>
  );
}

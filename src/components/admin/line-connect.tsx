"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import { useConfirm } from "@/components/admin/confirm";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import type { LineError, LineStatus } from "@/domain/line";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/lib/action";
import { connectLineAction, disconnectLineAction } from "@/server/actions/line";

export interface LineState {
  status: LineStatus;
  error: LineError | null;
  pincode: string | null;
  displayName: string | null;
  qrImage: string | null;
  workerOnline: boolean;
  keyReady: boolean;
}

const TONE = { disconnected: "neutral", connecting: "warning", waiting_scan: "warning", waiting_pin: "warning", connected: "success", error: "danger" } as const;

const Notice = ({ children }: { children: string }) => (
  <p role="status" className="flex items-start gap-2 rounded-card bg-warning-soft px-4 py-3 text-sm text-ink">
    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
    {children}
  </p>
);

export function LineConnect({ state }: { state: LineState }) {
  const l = useI18n().t.admin.line;
  const ask = useConfirm();
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const waiting = state.status === "connecting" || state.status === "waiting_scan" || state.status === "waiting_pin";

  // The server changes the state, so the page asks again: often while signing in, now and then otherwise.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), waiting ? 2_000 : 10_000);
    return () => clearInterval(timer);
  }, [router, waiting]);

  const run = (action: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await action();
      if (r.ok) toast.success(r.message ?? "");
      else toast.error(r.error);
    });

  const disconnect = async () => {
    const answer = await ask({ title: l.disconnect, note: l.disconnectNote, tone: "danger", confirmLabel: l.disconnect });
    if (answer.ok) run(disconnectLineAction);
  };

  const idle = state.status === "disconnected" || state.status === "error";

  return (
    <div className="flex max-w-xl flex-col gap-4">
      <Notice>{l.risk}</Notice>
      {!state.keyReady && <Notice>{l.noKey}</Notice>}
      {!state.workerOnline && <Notice>{l.workerOff}</Notice>}
      <Card className="flex flex-col items-start gap-4 p-5">
        <div aria-live="polite" className="flex flex-col items-start gap-4">
          <Badge tone={TONE[state.status]}>{l.status[state.status]}</Badge>
          {state.status === "error" && state.error && <p className="text-sm text-danger">{l.errors[state.error]}</p>}
          {state.status === "waiting_scan" && state.qrImage && (
            <>
              <p className="text-sm text-ink-2">{l.scan}</p>
              {/* A data: URL made on the server; next/image has nothing to optimise here. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={state.qrImage} alt={l.qrAlt} width={256} height={256} className="rounded-control border border-line bg-white" />
            </>
          )}
          {state.status === "waiting_pin" && state.pincode && (
            <>
              <p className="text-sm text-ink-2">{l.pin}</p>
              <p className="tnum text-4xl font-semibold tracking-[0.2em] text-ink">{state.pincode}</p>
            </>
          )}
          {state.status === "connected" && state.displayName && (
            <p className="text-sm text-ink-2">
              {l.account}: <span className="font-medium text-ink">{state.displayName}</span>
            </p>
          )}
        </div>
        {idle ? (
          <Button loading={pending} disabled={!state.keyReady || !state.workerOnline} onClick={() => run(connectLineAction)}>
            {state.status === "error" ? l.retry : l.connect}
          </Button>
        ) : (
          <Button variant={waiting ? "secondary" : "danger"} loading={pending} onClick={waiting ? () => run(disconnectLineAction) : disconnect}>
            {waiting ? l.cancel : l.disconnect}
          </Button>
        )}
        {state.status === "error" && (
          <Button variant="secondary" loading={pending} onClick={disconnect}>
            {l.disconnect}
          </Button>
        )}
      </Card>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/i18n/client";
import { fmt, formatDateTime } from "@/i18n/format";
import { refetchResultsAction } from "@/server/actions/admin";

export interface ApiSyncView {
  lastOk: number | null;
  lastError: string | null;
  /** paid rounds whose result the API has since changed */
  changed: { roundId: number; name: string }[];
}

export function ApiSyncBar({ sync }: { sync: ApiSyncView }) {
  const { lang, t } = useI18n();
  const a = t.admin.ops.results.api;
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <section aria-label={a.title} className="mb-4 flex flex-col gap-2 rounded-card border border-line bg-surface p-4 text-sm shadow-card">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1">
          <span className="font-semibold">{a.title}</span>{" "}
          <span className="text-ink-2">{sync.lastOk ? fmt(a.lastOk, { time: formatDateTime(sync.lastOk, lang) }) : a.never}</span>
        </p>
        <Button
          type="button"
          variant="secondary"
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await refetchResultsAction();
              if (r.ok) toast.success(r.message ?? a.refetch);
              else toast.error(r.error);
            })
          }
        >
          {a.refetch}
        </Button>
      </div>
      {sync.lastError && <p className="text-danger">{fmt(a.lastError, { error: sync.lastError })}</p>}
      {sync.changed.length > 0 && (
        <div className="text-danger">
          <p className="font-semibold">{a.changedPaid}</p>
          <ul className="list-inside list-disc">
            {sync.changed.map((c) => (
              <li key={c.roundId}>
                <Link href={`/rounds/${c.roundId}`} className="underline">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
          <p className="text-xs">{a.changedPaidHint}</p>
        </div>
      )}
    </section>
  );
}

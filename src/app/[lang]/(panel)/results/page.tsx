import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ApiSyncBar } from "@/components/admin/api-sync-bar";
import { ApiWaiting } from "@/components/admin/api-waiting";
import { BulkResults } from "@/components/admin/bulk-results";
import { PayoutApprovals } from "@/components/admin/payout-approvals";
import { LATE_AFTER_MS } from "@/server/services/result-queue";
import { Card, EmptyState, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { fmt } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getAwaitingResults } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.ops.results.title);

export default async function ResultsPage() {
  const r = (await getI18n()).t.admin.ops.results;
  return (
    <>
      <PageHeader title={r.title} description={r.description} />
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const [{ rounds, groups, sync, autoPay, approvals }, { t }] = await Promise.all([getAwaitingResults(), getI18n()]);
  // Rounds the API may still answer are only listed, folded: the work is the rest.
  const work = rounds.flatMap((r) => (r.needs === "waiting" ? [] : [{ ...r, needs: r.needs }]));
  const waiting = rounds.flatMap((r) =>
    r.needs === "waiting" ? [{ id: r.id, shortName: r.shortName, label: r.label, flag: r.flag, drawAt: r.drawAt, lateAt: r.drawAt + LATE_AFTER_MS, bills: r.bills, fetched: r.api !== null }] : [],
  );
  return (
    <section aria-labelledby="to-enter" className="flex flex-col gap-4">
      {sync && <ApiSyncBar sync={sync} />}
      {autoPay && !autoPay.enabled && (
        <p role="status" className="rounded-card border border-danger/40 bg-danger/5 px-4 py-3 text-sm font-medium text-danger">
          {t.admin.ops.results.queue.paused}{" "}
          <Link href="/lotto-links" className="underline">
            {t.admin.ops.results.queue.pausedLink}
          </Link>
        </p>
      )}
      <PayoutApprovals rows={approvals} />
      {work.length === 0 ? (
        <Card>
          <EmptyState icon={<CheckCircle2 className="size-6" aria-hidden="true" />} title={t.admin.ops.results.emptyTitle} description={t.admin.ops.results.emptyBody} />
        </Card>
      ) : (
        <div>
          <SectionTitle id="to-enter">{fmt(t.admin.ops.confirmResult.enterHeading, { n: work.length })}</SectionTitle>
          <BulkResults rows={work} groups={groups} />
        </div>
      )}
      <ApiWaiting rows={waiting} />
    </section>
  );
}

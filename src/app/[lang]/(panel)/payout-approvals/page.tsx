import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { PayoutApprovals } from "@/components/admin/payout-approvals";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getPayoutApprovals } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.ops.payoutApprovals.title);

export default async function PayoutApprovalsPage() {
  const p = (await getI18n()).t.admin.ops.payoutApprovals;
  return (
    <>
      <PageHeader title={p.title} description={p.description} />
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const [{ rows, autoPay }, { t }] = await Promise.all([getPayoutApprovals(), getI18n()]);
  const p = t.admin.ops.payoutApprovals;
  return (
    <section className="flex flex-col gap-4">
      {!autoPay.approve && (
        <p role="status" className="rounded-card border border-line bg-surface px-4 py-3 text-sm text-ink-2">
          {p.modeOff}{" "}
          <Link href="/lotto-links" className="text-brand underline">
            {p.modeOffLink}
          </Link>
        </p>
      )}
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={<CheckCircle2 className="size-6" aria-hidden="true" />} title={p.emptyTitle} description={p.emptyBody} />
        </Card>
      ) : (
        <PayoutApprovals rows={rows} />
      )}
    </section>
  );
}

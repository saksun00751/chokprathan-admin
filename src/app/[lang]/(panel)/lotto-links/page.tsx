import { Suspense } from "react";
import { AutoPaySettings } from "@/components/admin/auto-pay-settings";
import { LinkBoard } from "@/components/admin/link-board";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminLinkBoard } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.ops.lottoLinks.title);

export default async function LottoLinksPage() {
  const b = (await getI18n()).t.admin.ops.lottoLinks;
  return (
    <>
      <PageHeader title={b.title} description={b.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const [board, { t }] = await Promise.all([getAdminLinkBoard(), getI18n()]);
  // Without the key, or before the migration and grants, every save would fail: say why instead.
  if (!board.configured || !board.ready)
    return (
      <Card>
        <EmptyState title={board.configured ? t.admin.ops.results.api.notReady : t.admin.ops.lottoLinks.notConfigured} />
      </Card>
    );
  return (
    <div className="flex flex-col gap-5">
      <AutoPaySettings value={board.autoPay} lineAlerts={board.lineAlerts} />
      <LinkBoard lottos={board.lottos} links={board.links} latest={board.latest} />
    </div>
  );
}

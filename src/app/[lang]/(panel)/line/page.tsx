import { Suspense } from "react";
import { LineConnect } from "@/components/admin/line-connect";
import { LineContacts } from "@/components/admin/line-contacts";
import { PageHeader, Skeleton } from "@/components/ui/primitives";
import { getI18n, titled } from "@/i18n/rsc";
import { getLinePage } from "@/server/data/line";

export const generateMetadata = () => titled((t) => t.admin.line.title);

export default async function LinePage() {
  const l = (await getI18n()).t.admin.line;
  return (
    <>
      <PageHeader title={l.title} description={l.description} />
      <Suspense fallback={<Skeleton className="h-72 max-w-xl rounded-card" />}>
        <Body />
      </Suspense>
    </>
  );
}

async function Body() {
  const { connection, contacts, retentionDays } = await getLinePage();
  return (
    <>
      <LineConnect state={connection} />
      <LineContacts contacts={contacts} connected={connection.status === "connected"} retentionDays={retentionDays} />
    </>
  );
}

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { Pager } from "@/components/admin/pager";
import { Card, EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { typeLabel } from "@/domain/line";
import { formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { MESSAGES_PER_PAGE } from "@/server/line/records";
import { getChatPage } from "@/server/data/line";

export const generateMetadata = () => titled((t) => t.admin.line.chats.title);

export default function ChatPage({ params, searchParams }: PageProps<"/[lang]/chats/[mid]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ params, searchParams }: Pick<PageProps<"/[lang]/chats/[mid]">, "params" | "searchParams">) {
  const [{ mid }, { page: raw }] = await Promise.all([params, searchParams]);
  const page = Math.max(1, Math.min(10_000, Math.trunc(Number(raw)) || 1));
  const [chat, { lang, t }] = await Promise.all([getChatPage(mid, page), getI18n()]);
  if (!chat) notFound();
  const c = t.admin.line.chats;
  return (
    <>
      <AutoRefresh everyMs={10_000} />
      <Link href="/chats" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-brand">
        <ChevronLeft className="size-4" aria-hidden="true" />
        {c.back}
      </Link>
      <PageHeader title={chat.name || "-"} description={c.incomingOnly} />
      {chat.messages.length === 0 ? (
        <EmptyState title={c.empty} />
      ) : (
        <ol className="flex max-w-2xl flex-col gap-3">
          {chat.messages.map((m) => (
            <li key={m.id}>
              <Card className="px-4 py-3">
                {/* Plain text only: nothing a sender writes becomes a link or markup. */}
                {m.unsentAt !== null ? (
                  <p className="text-sm text-ink-3 italic">{c.unsent}</p>
                ) : m.type === "TEXT" ? (
                  <p className="text-sm break-words whitespace-pre-wrap text-ink">{m.text}</p>
                ) : (
                  <p className="text-sm break-words whitespace-pre-wrap text-ink">
                    <span className="text-ink-3">[{typeLabel(c.types, m.type)}]</span> {m.text}
                  </p>
                )}
                <p className="tnum mt-1 text-xs text-ink-3">{formatDateTime(m.sentAt, lang)}</p>
              </Card>
            </li>
          ))}
        </ol>
      )}
      <Pager page={page} older={page * MESSAGES_PER_PAGE < chat.total} href={(n) => `/chats/${mid}?page=${n}`} words={c.pager} />
    </>
  );
}

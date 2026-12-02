import Link from "next/link";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { PageNumbers } from "@/components/admin/page-numbers";
import { Table, Td, Th } from "@/components/admin/ui";
import { EmptyState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { CHAT_PAGE_SIZES, chatsHref, parseChatFilter, typeLabel } from "@/domain/line";
import { fmt, formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getChatsPage } from "@/server/data/line";

export const generateMetadata = () => titled((t) => t.admin.line.chats.title);

export default async function ChatsPage({ searchParams }: PageProps<"/[lang]/chats">) {
  const c = (await getI18n()).t.admin.line.chats;
  return (
    <>
      <PageHeader title={c.title} description={c.description} />
      <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/[lang]/chats">, "searchParams">) {
  const filter = parseChatFilter(await searchParams);
  const { search, size } = filter;
  const [{ messages, total, page }, { lang, t }] = await Promise.all([getChatsPage(filter), getI18n()]);
  const c = t.admin.line.chats;
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <>
      <AutoRefresh everyMs={5_000} />
      <form method="get" className="mb-5 flex gap-2">
        <input name="q" defaultValue={search} placeholder={c.search} aria-label={c.search} className="h-11 w-full max-w-md rounded-control border border-line-strong bg-surface px-3" />
        {/* A new search or page size starts at page 1. */}
        {size !== CHAT_PAGE_SIZES[0] && <input type="hidden" name="size" value={size} />}
        <button type="submit" className="h-11 rounded-control bg-ink px-4 text-sm font-semibold text-white">
          {c.searchButton}
        </button>
      </form>
      {messages.length === 0 ? (
        <EmptyState title={search ? c.noMatch : c.empty} />
      ) : (
        <Table minWidth={620}>
          <thead>
            <tr>
              <Th>{c.time}</Th>
              <Th>{c.person}</Th>
              <Th>{c.messages}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {messages.map((m) => (
              <tr key={m.id} className="align-top hover:bg-panel">
                <Td className="tnum whitespace-nowrap text-ink-3">{formatDateTime(m.sentAt, lang)}</Td>
                <Td className="whitespace-nowrap">
                  <Link href={`/chats/${m.mid}`} className="font-medium hover:text-brand">
                    {m.name || "-"}
                  </Link>
                </Td>
                {/* The whole message, as plain text: nothing a sender writes becomes a link or markup. */}
                <Td className="w-full">
                  {m.unsentAt !== null ? (
                    <span className="text-ink-3 italic">{c.unsent}</span>
                  ) : m.type === "TEXT" ? (
                    <span className="break-words whitespace-pre-wrap text-ink">{m.text}</span>
                  ) : (
                    <>
                      <span className="text-ink-3">[{typeLabel(c.types, m.type)}]</span>
                      {m.text && <span className="ml-1.5 break-words whitespace-pre-wrap text-ink">{m.text}</span>}
                    </>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {total > 0 && (
        <div className="mt-4 flex flex-col items-center gap-3">
          <PageNumbers page={page} pages={pages} href={(n) => chatsHref({ ...filter, page: n })} words={{ ...c.pager, label: c.pages }} />
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm text-ink-3">
            <p className="tnum">{fmt(c.range, { from: (page - 1) * size + 1, to: (page - 1) * size + messages.length, total })}</p>
            <div className="flex items-center gap-1">
              <span>{c.perPage}</span>
              {CHAT_PAGE_SIZES.map((n) => (
                <Link
                  key={n}
                  href={chatsHref({ search, size: n, page: 1 })}
                  aria-current={n === size ? "true" : undefined}
                  className={`tnum rounded-control px-2.5 py-1 font-medium ${n === size ? "bg-panel text-ink" : "text-brand hover:bg-brand-soft"}`}
                >
                  {n}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

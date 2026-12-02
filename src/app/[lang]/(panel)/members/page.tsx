import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { formatBaht } from "@/core/rules/money";
import { PageNumbers } from "@/components/admin/page-numbers";
import { Badge, Card, Money, PageHeader, Skeleton, TabLinks } from "@/components/ui/primitives";
import { MEMBER_PAGE_SIZES, MEMBER_STATUSES, memberListHref, parseMemberList, type MemberListView, type MemberSort } from "@/domain/member-list";
import { fmt, formatDate, formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { cn } from "@/lib/cn";
import { getMembers } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.people.members.title);

/** One set of columns for the header and every row, from `xl` up. */
const COLUMNS = "xl:grid xl:grid-cols-[40px_minmax(0,1fr)_115px_115px_105px_105px_135px_16px] xl:items-center xl:gap-3";

export default async function AdminMembersPage({ searchParams }: PageProps<"/[lang]/members">) {
  const m = (await getI18n()).t.admin.people.members;
  return (
    <>
      <PageHeader title={m.title} description={m.description} />
      <Suspense fallback={<Skeleton className="h-[520px] rounded-card" />}>
        <MembersBody searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function MembersBody({ searchParams }: Pick<PageProps<"/[lang]/members">, "searchParams">) {
  const asked = parseMemberList(await searchParams);
  const [data, { lang, t }] = await Promise.all([getMembers(asked), getI18n()]);
  const mm = t.admin.people.members;
  const view: MemberListView = { ...asked, page: data.page };
  const statusLabel = { all: mm.all, active: mm.active, suspended: mm.suspended, closed: mm.closed };
  const sortHead = (sort: MemberSort, label: string, className?: string) => (
    <Link
      href={memberListHref(view, { sort })}
      aria-current={view.sort === sort ? "true" : undefined}
      className={cn("whitespace-nowrap hover:text-ink", view.sort === sort && "font-semibold text-ink", className)}
    >
      {label}
      {view.sort === sort && <span aria-hidden="true"> ↓</span>}
    </Link>
  );
  return (
    <>
      <form method="get" action="" className="mb-4 flex gap-2">
        {view.status !== "all" && <input type="hidden" name="status" value={view.status} />}
        {view.sort !== "joined" && <input type="hidden" name="sort" value={view.sort} />}
        {view.limit !== MEMBER_PAGE_SIZES[0] && <input type="hidden" name="limit" value={view.limit} />}
        <label className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <input
            key={view.q}
            name="q"
            defaultValue={view.q}
            placeholder={mm.search}
            aria-label={mm.search}
            className="h-11 w-full rounded-control border border-line-strong bg-surface pr-3 pl-9"
          />
        </label>
        <button type="submit" className="h-11 shrink-0 rounded-control bg-ink px-4 text-sm font-semibold text-white">
          {mm.searchButton}
        </button>
      </form>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <TabLinks
          label={mm.status}
          items={MEMBER_STATUSES.map((status) => ({
            href: memberListHref(view, { status }),
            label: statusLabel[status],
            active: view.status === status,
            count: data.counts[status],
          }))}
        />
        <p className="tnum text-sm text-ink-3">{fmt(mm.found, { n: data.total.toLocaleString("en-US") })}</p>
      </div>
      <Card className="overflow-hidden">
        <nav aria-label={mm.sortBy} className={cn("flex flex-wrap gap-x-4 gap-y-1 border-b border-line bg-panel px-4 py-2.5 text-xs text-ink-3", COLUMNS)}>
          <span className="hidden text-center xl:block">{mm.no}</span>
          <span className="hidden xl:block">{mm.name}</span>
          <span className="hidden text-center xl:block">{mm.phone}</span>
          {sortHead("balance", mm.balance, "xl:text-center")}
          {sortHead("bets", mm.turnover, "xl:text-center")}
          {sortHead("joined", mm.joined, "xl:text-center")}
          {sortHead("login", mm.lastLogin, "xl:text-center")}
          <span aria-hidden="true" className="hidden xl:block" />
        </nav>
        <ul className="divide-y divide-line">
          {data.members.map((m) => (
            <li key={m.id}>
              <Link href={`/members/${m.id}`} className={cn("flex flex-col gap-2 px-4 py-3 text-sm hover:bg-panel", COLUMNS)}>
                <span className="tnum hidden text-center text-ink-3 xl:block">{m.no}</span>
                <span className="flex min-w-0 items-center gap-3">
                  <span className="tnum shrink-0 text-xs text-ink-3 xl:hidden">{m.no}.</span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                    <span className="truncate font-semibold">{m.name || "-"}</span>
                    {m.status !== "active" && <Badge tone="danger">{m.status === "closed" ? mm.closed : mm.suspended}</Badge>}
                    {m.blocked && <Badge tone="danger">{mm.blocked}</Badge>}
                    {m.owed > 0 && <Badge tone="warning">{fmt(mm.owed, { amount: formatBaht(m.owed, { decimals: "auto" }) })}</Badge>}
                  </span>
                </span>
                <Cell label={mm.phone}>
                  <span className="tnum whitespace-nowrap">{m.phone ?? "-"}</span>
                </Cell>
                <Cell label={mm.balance}>
                  <Money satang={m.balance} className="font-semibold" />
                </Cell>
                <Cell label={mm.turnover}>
                  <Money satang={m.bets ?? 0} decimals="auto" />
                </Cell>
                <Cell label={mm.joined}>
                  <span className="tnum whitespace-nowrap text-ink-2">{formatDate(m.created_at, lang)}</span>
                </Cell>
                <Cell label={mm.lastLogin}>
                  <span className="tnum whitespace-nowrap text-ink-2">{m.last_login_at ? formatDateTime(m.last_login_at, lang) : "-"}</span>
                </Cell>
                <ChevronRight className="hidden size-4 text-ink-3 xl:block" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        {data.members.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-3">{mm.empty}</p>}
      </Card>
      <div className="mt-4 flex flex-col items-center gap-3 text-sm lg:flex-row lg:justify-between">
        <p className="tnum text-ink-3">
          {fmt(mm.range, { from: data.members[0]?.no ?? 0, to: data.members.at(-1)?.no ?? 0, n: data.total.toLocaleString("en-US") })}
        </p>
        <PageNumbers
          page={data.page}
          pages={data.pages}
          href={(page) => memberListHref(view, { page })}
          words={{ label: mm.pages, newer: mm.prev, older: mm.next, page: mm.pageN }}
        />
        <nav aria-label={mm.perPage} className="flex items-center gap-1">
          <span className="mr-1 text-ink-3">{mm.perPage}</span>
          {MEMBER_PAGE_SIZES.toSorted((a, b) => a - b).map((limit) => (
            <Link
              key={limit}
              href={memberListHref(view, { limit })}
              aria-current={view.limit === limit ? "true" : undefined}
              className={cn(
                "tnum inline-flex h-9 min-w-9 items-center justify-center rounded-control px-2.5 font-medium",
                view.limit === limit ? "bg-ink text-white" : "text-ink-2 hover:bg-panel",
              )}
            >
              {limit}
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}

/** A value in a row: on phones it sits on its own line behind its name, from `xl` up the column header names it. */
function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="flex items-baseline justify-between gap-3 xl:block xl:text-center">
      <span className="text-xs text-ink-3 xl:sr-only">{label}</span>
      {children}
    </span>
  );
}

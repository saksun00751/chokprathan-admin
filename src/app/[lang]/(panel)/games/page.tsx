import Link from "next/link";
import { Suspense } from "react";
import { GameTable } from "@/components/admin/game-table";
import { GameSyncButton } from "@/components/admin/games-admin";
import { Table, Td, Th } from "@/components/admin/ui";
import { CopyButton } from "@/components/ui/action-button";
import { Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { GAME_GROUPS } from "@/domain/game-products";
import { fmt, formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminGames } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.games.title);

export default async function AdminGamesPage() {
  const ga = (await getI18n()).t.admin.content.games;
  return (
    <>
      <PageHeader title={ga.title} description={ga.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <GamesBody />
      </Suspense>
    </>
  );
}

async function GamesBody() {
  const [data, { lang, t }] = await Promise.all([getAdminGames(), getI18n()]);
  const ga = t.admin.content.games;
  const groups = t.site.games.categories;
  return (
    <div className="flex flex-col gap-8">
      {!data.ready && <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{ga.notReady}</p>}

      <section aria-label={ga.connection} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface px-4 py-3">
        <div className="mr-auto text-sm">
          <p className={data.connection.ready ? "font-medium" : "font-medium text-warning"}>
            {data.connection.ready ? fmt(ga.apiReady, { host: data.connection.host ?? "-" }) : ga.apiMissing}
          </p>
          <p className="text-ink-3">
            {fmt(ga.identity, { prefix: data.connection.prefix, currency: data.connection.currency })} ·{" "}
            {data.lastSync ? fmt(ga.lastSync, { time: formatDateTime(data.lastSync, lang) }) : ga.never}
          </p>
        </div>
        <GameSyncButton ready={data.connection.ready} />
        {data.callbackUrl && (
          <div className="flex w-full flex-wrap items-center gap-2 border-t border-line pt-3 text-sm">
            <div className="mr-auto min-w-0">
              <p className="text-ink-3">{ga.callbackUrl}</p>
              <p className="break-all font-mono">{data.callbackUrl}</p>
            </div>
            <CopyButton text={data.callbackUrl} />
          </div>
        )}
      </section>

      <section aria-labelledby="game-products">
        <SectionTitle id="game-products">{ga.products}</SectionTitle>
        {data.products.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{ga.noProducts}</p>
        ) : (
          <GameTable products={data.products} groups={groups} logos={data.logosReady} icons={data.iconsReady} />
        )}
      </section>

      <section aria-labelledby="game-stats">
        <SectionTitle id="game-stats">{ga.stats}</SectionTitle>
        <Table minWidth={640}>
          <thead>
            <tr>
              <Th>{ga.group}</Th>
              <Th align="right">{ga.today}</Th>
              <Th align="right">{ga.week}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {GAME_GROUPS.map((k) => (
              <tr key={k}>
                <Td>{groups[k]}</Td>
                {[data.today[k], data.week[k]].map((s, i) => (
                  <Td key={i} align="right">
                    <span className="block font-semibold">
                      <Money satang={s.bets - s.paid} sign decimals="auto" />
                    </span>
                    <span className="tnum block text-xs text-ink-3">
                      {fmt(ga.statLine, { n: s.n.toLocaleString("en-US") })} · {ga.bets} <Money satang={s.bets} decimals="auto" /> · {ga.paid}{" "}
                      <Money satang={s.paid} decimals="auto" />
                    </span>
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="mt-2 text-xs text-ink-3">{ga.netHint}</p>
      </section>

      <section aria-labelledby="game-shortfalls">
        <SectionTitle id="game-shortfalls">{ga.shortfalls}</SectionTitle>
        <p className="mb-2 text-sm text-ink-3">{ga.shortfallsHint}</p>
        {data.shortfalls.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{ga.noShortfalls}</p>
        ) : (
          <Table minWidth={560}>
            <tbody className="divide-y divide-line">
              {data.shortfalls.map((s) => (
                <tr key={s.id}>
                  <Td className="whitespace-nowrap text-ink-2">{formatDateTime(s.created_at, lang)}</Td>
                  <Td>
                    <Link href={`/members/${s.user_id}`} className="font-medium hover:text-brand">
                      {s.name}
                    </Link>
                    <span className="tnum block text-xs text-ink-3">{s.phone}</span>
                  </Td>
                  <Td className="font-mono text-xs">
                    {s.product_id} · {s.txn_id}
                  </Td>
                  <Td align="right">
                    <Money satang={s.shortfall} className="font-semibold text-danger" />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}

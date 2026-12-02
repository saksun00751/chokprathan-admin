import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MemberCloseForm, MemberEditForm, MemberPasswordForm, MemberStatusForm } from "@/components/admin/forms";
import { MemberBlockForm, MemberUnblockForm } from "@/components/admin/blocklist";
import { DebtList } from "@/components/admin/debt-list";
import { MemberAdjust } from "@/components/admin/member-adjust";
import { ModalButton } from "@/components/admin/modal-button";
import { Figure } from "@/components/admin/ui";
import { CopyButton } from "@/components/ui/action-button";
import { Badge, Card, InfoRow, Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { BILL_TONE, type BillStatus } from "@/domain/labels";
import { formatBaht } from "@/core/rules/money";
import { txActor, type TxActor } from "@/domain/tx-actor";
import { fmt, formatDate, formatDateTime } from "@/i18n/format";
import { bankName } from "@/i18n/labels";
import { getI18n, titled } from "@/i18n/rsc";
import { cn } from "@/lib/cn";
import { getMember } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.people.member.title);

/** Notes the system writes for these types repeat the type itself; staff-written notes are kept. */
const STAFF_NOTE_TYPES = new Set(["adjust", "withdraw_refund"]);

export default function AdminMemberPage({ params }: PageProps<"/[lang]/members/[userId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
      <MemberBody params={params} />
    </Suspense>
  );
}

async function MemberBody({ params }: Pick<PageProps<"/[lang]/members/[userId]">, "params">) {
  const { userId } = await params;
  const [data, i18n] = await Promise.all([getMember(Number(userId)), getI18n()]);
  if (!data) notFound();
  const { lang, t: d } = i18n;
  const mb = d.admin.people.member;
  const mm = d.admin.people.members;
  const mc = d.admin.content.member;
  const { user, totals, bills, tx, upline, adjustments } = data;
  const closed = user.status === "closed";
  const canAdjustAny = !closed && (data.can.adjust || data.can.points);
  const blocks = data.blocks.map((b) => ({
    id: b.id,
    kind: b.kind,
    value: b.kind === "bank" ? `${b.bankCode ? bankName(b.bankCode, d) : d.admin.people.blocklist.anyBank} ${b.display}` : b.display,
    detail: fmt(mb.blockedBy, { reason: b.reason, staff: b.creator ?? "-", time: formatDateTime(b.createdAt, lang) }),
    others: b.others,
  }));
  const blocked = blocks.length > 0;
  const time = (at: number | null) => (at ? formatDateTime(at, lang) : "-");
  const actorName = (a: TxActor) => (a.by === "staff" ? a.name : a.by === "member" ? user.name : mb.txSystem);

  return (
    <>
      <PageHeader
        back={{ href: "/members", label: mb.back }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {user.name}
            {user.status === "active" ? <Badge tone="success">{mm.active}</Badge> : <Badge tone="danger">{closed ? mm.closed : mm.suspended}</Badge>}
            {data.blocks.length > 0 && <Badge tone="danger">{mb.blocked}</Badge>}
          </span>
        }
        description={fmt(mb.summary, { phone: user.phone ?? "-", date: formatDate(user.created_at, lang, "long"), ref: user.ref_code })}
        actions={
          <>
            {data.can.edit && !closed && (
              <ModalButton label={mc.editShort} title={mc.edit}>
                <MemberEditForm
                  userId={user.id}
                  showContact={data.can.contact}
                  current={{ name: user.name, phone: user.phone, bankCode: user.bank_code, bankAccount: user.bank_account, bankName: user.bank_name }}
                />
              </ModalButton>
            )}
            {blocked && data.can.block && (
              <ModalButton label={mc.unblockShort} title={mc.unblockTitle} variant="danger">
                <MemberUnblockForm blocks={blocks} suspended={user.status === "suspended"} />
              </ModalButton>
            )}
            {data.can.manage && !closed && (
              <ModalButton label={mc.setPassword} title={mc.resetPassword}>
                <MemberPasswordForm userId={user.id} />
              </ModalButton>
            )}
            {(data.can.close || (!closed && (data.can.manage || (data.can.block && !blocked)))) && (
              <ModalButton label={mc.manage} title={mc.manage}>
                <div className="flex flex-col divide-y divide-line [&>*]:py-5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
                  {data.can.block && !closed && !blocked && <MemberBlockForm userId={user.id} />}
                  {/* Reopening a closed account is the way back, so it sits outside the danger zone. */}
                  {data.can.close && closed && <MemberCloseForm userId={user.id} closed />}
                  {!closed && (data.can.manage || data.can.close) && (
                    <div>
                      <section aria-labelledby="danger-zone" className="rounded-card border border-danger bg-danger-soft/40">
                        <h3 id="danger-zone" className="flex items-center gap-2 border-b border-danger/30 px-4 py-2.5 text-sm font-semibold text-danger">
                          <TriangleAlert className="size-4" aria-hidden="true" />
                          {mc.dangerZone}
                        </h3>
                        <div className="flex flex-col divide-y divide-danger/20 px-4 [&>*]:py-4">
                          {data.can.manage && <MemberStatusForm userId={user.id} status={user.status} />}
                          {data.can.close && <MemberCloseForm userId={user.id} closed={false} />}
                        </div>
                      </section>
                    </div>
                  )}
                </div>
              </ModalButton>
            )}
          </>
        }
      />
      <p className="mb-6 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-ink-3">{d.admin.content.games.gameUser}</span>
        <span className="font-mono font-semibold">{data.gameUser}</span>
        <CopyButton text={data.gameUser} />
      </p>
      {closed && (
        <p role="status" className="mb-6 rounded-card border border-danger bg-danger-soft px-4 py-3 text-sm text-danger">
          {fmt(mb.closedBanner, {
            time: user.closed_at ? formatDateTime(user.closed_at, lang) : "-",
            staff: user.closed_by_name ?? "-",
            reason: user.close_reason ?? "-",
          })}
        </p>
      )}
      {data.blocks.length > 0 && (
        <section role="status" className="mb-6 rounded-card border border-danger bg-danger-soft px-4 py-3 text-sm">
          <p className="font-semibold text-danger">{mb.blockedBanner}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {blocks.map((b) => (
              <li key={b.id} className="text-ink">
                <span className="font-medium">
                  {d.admin.people.blocklist.kinds[b.kind]}: <span className="tnum">{b.value}</span>
                </span>
                <span className="block text-xs text-ink-2">{b.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <dl className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Figure label={mb.balance}>
          <Money satang={user.balance} />
        </Figure>
        <Figure
          label={mb.points}
          hint={
            data.pointRule.enabled
              ? fmt(mb.pointsHint, { amount: formatBaht(data.pointRule.every, { decimals: "auto" }), n: data.pointRule.points.toLocaleString("en-US") })
              : mb.pointsOff
          }
        >
          <span className="tnum">{data.points.toLocaleString("en-US")}</span>
        </Figure>
        <Figure label={mb.rewards}>
          <Money satang={user.cashback_balance} decimals="auto" /> / <Money satang={user.affiliate_balance} decimals="auto" />
        </Figure>
        <Figure
          label={mb.netResult}
          tone={totals.payout - totals.stake >= 0 ? "good" : "bad"}
          hint={
            <>
              {mb.settled} <Money satang={totals.stake} decimals="auto" /> · {fmt(d.admin.shell.bills, { n: totals.bills })}
            </>
          }
        >
          <Money satang={totals.payout - totals.stake} sign decimals="auto" />
        </Figure>
      </dl>

      <div className={cn("mb-6 grid grid-cols-1 gap-6 lg:items-start", canAdjustAny && "lg:grid-cols-[380px_minmax(0,1fr)]")}>
        {canAdjustAny && (
          <MemberAdjust
            key={user.id}
            userId={user.id}
            balance={user.balance}
            points={data.points}
            pointRule={data.pointRule}
            canCredit={data.can.adjust}
            canPoints={data.can.points}
          />
        )}
        <section aria-labelledby="info" className="min-w-0">
          <Card className="p-5">
            <h2 id="info" className="mb-2 text-lg font-semibold">
              {mb.title}
            </h2>
            <dl className="divide-y divide-line">
              <InfoRow label={mc.bank}>{bankName(user.bank_code, d)}</InfoRow>
              <InfoRow label={mc.account}>
                <span className="tnum tracking-[0.04em]">{user.bank_account ?? "-"}</span>
              </InfoRow>
              <InfoRow label={mc.accountName}>{user.bank_name ?? "-"}</InfoRow>
              {upline && (
                <InfoRow label={mb.upline}>
                  <Link href={`/members/${upline.id}`} className="text-brand hover:underline">
                    {upline.name} ({upline.phone})
                  </Link>
                </InfoRow>
              )}
              <InfoRow label={mb.deposits}>
                <Money satang={totals.deposits} />
              </InfoRow>
              <InfoRow label={mb.withdrawals}>
                <Money satang={totals.withdrawals} />
              </InfoRow>
              <InfoRow label={mb.firstDeposit}>{time(user.first_deposit_at)}</InfoRow>
              <InfoRow label={mb.lastLogin}>{time(user.last_login_at)}</InfoRow>
              <InfoRow label={mb.lastIp}>
                <span className="tnum break-all">{user.last_ip ?? "-"}</span>
              </InfoRow>
              {user.turnover_required > 0 && (
                <InfoRow label={mb.turnoverLeft}>
                  <Money satang={user.turnover_required} className="text-warning" />
                </InfoRow>
              )}
              {user.staff_note && (
                <InfoRow label={mb.staffNote}>
                  <span className="break-words whitespace-pre-line">{user.staff_note}</span>
                </InfoRow>
              )}
            </dl>
          </Card>
        </section>
      </div>

      {data.debts.length > 0 && (
        <section aria-labelledby="debts" className="mb-6">
          <SectionTitle id="debts">{d.admin.people.debts.title}</SectionTitle>
          <DebtList debts={data.debts} canWriteOff={data.can.writeOff} />
        </section>
      )}

      <section aria-labelledby="history">
        <SectionTitle id="history">{mb.history}</SectionTitle>
        <div className="flex flex-wrap gap-2">
          <ModalButton
            size="lg"
            label={<HistoryLabel text={mb.histBills} count={bills.length} limit={15} />}
            title={mb.bills}
            description={fmt(mb.latest, { n: bills.length })}
          >
            <div className="divide-y divide-line">
              {bills.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <span className="block font-medium">
                      {b.lotto} <span className="font-normal text-ink-3">{b.label}</span>
                    </span>
                    <span className="tnum block text-xs text-ink-3">
                      {b.code} · {formatDateTime(b.created_at, lang)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Money
                      satang={b.status === "won" ? b.total_payout : b.total_stake}
                      decimals="auto"
                      className={b.status === "won" ? "font-semibold text-gold-text" : ""}
                    />
                    <Badge tone={BILL_TONE[b.status as BillStatus]}>{d.lotto.billStatus[b.status as BillStatus]}</Badge>
                  </span>
                </div>
              ))}
              {bills.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-3">{mb.noBills}</p>}
            </div>
          </ModalButton>
          <ModalButton
            size="lg"
            label={<HistoryLabel text={mb.histTx} count={tx.length} limit={20} />}
            title={mb.tx}
            description={fmt(mb.latest, { n: tx.length })}
          >
            <div className="divide-y divide-line">
              {tx.length === 0 && <p className="py-6 text-center text-sm text-ink-3">{mb.noTx}</p>}
              {tx.map((t) => (
                <div key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <span className="block font-medium">
                      {d.lotto.tx[t.type as keyof typeof d.lotto.tx] ?? t.type}
                      {t.wallet !== "balance" && (
                        <span className="ml-1.5 text-xs text-ink-3">({t.wallet === "cashback" ? mb.cashbackWallet : mb.affiliateWallet})</span>
                      )}
                    </span>
                    <span className="block text-xs text-ink-3">
                      {formatDateTime(t.created_at, lang)}
                      {t.note && STAFF_NOTE_TYPES.has(t.type) && ` · ${t.note}`}
                      {t.ref && <span className="tnum"> · {t.ref}</span>}
                    </span>
                    <span className="block text-xs text-ink-2">{fmt(mb.txBy, { name: actorName(txActor(t.type, t.actor_id, t.staff)) })}</span>
                  </span>
                  <Money satang={t.amount} sign className={t.amount > 0 ? "font-semibold text-success" : "font-semibold"} />
                </div>
              ))}
            </div>
          </ModalButton>
          <ModalButton
            size="lg"
            label={<HistoryLabel text={mb.histPoints} count={data.pointMoves.length} limit={50} />}
            title={mb.pointsHistory}
            description={fmt(mb.latest, { n: data.pointMoves.length })}
          >
            <div className="overflow-x-auto">
              {data.pointMoves.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-ink-3">{mb.noPointMoves}</p>
              ) : (
                <table className="w-full min-w-[620px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ink-3">
                      <th className="px-4 py-2 font-medium">{mb.colTime}</th>
                      <th className="px-4 py-2 font-medium">{mb.colKind}</th>
                      <th className="px-4 py-2 font-medium">{mb.colStaff}</th>
                      <th className="px-4 py-2 text-right font-medium">{mb.colPoints}</th>
                      <th className="px-4 py-2 text-right font-medium">{mb.colPointsBalance}</th>
                      <th className="px-4 py-2 font-medium">{mb.colReason}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.pointMoves.map((p) => (
                      <tr key={p.id} className="align-top">
                        <td className="tnum px-4 py-2 whitespace-nowrap text-ink-2">{formatDateTime(p.created_at, lang)}</td>
                        <td className="px-4 py-2">
                          {mb.pointKinds[p.kind as keyof typeof mb.pointKinds] ?? p.kind}
                          {p.ref && <span className="tnum block text-xs text-ink-3">{p.ref}</span>}
                        </td>
                        <td className="px-4 py-2">{p.staff ?? "-"}</td>
                        <td className={`tnum px-4 py-2 text-right font-semibold ${p.amount > 0 ? "text-success" : "text-danger"}`}>
                          {p.amount > 0 ? "+" : ""}
                          {Number(p.amount).toLocaleString("en-US")}
                        </td>
                        <td className="tnum px-4 py-2 text-right whitespace-nowrap text-ink-2">
                          {p.before.toLocaleString("en-US")} → {Number(p.balance_after).toLocaleString("en-US")}
                        </td>
                        <td className="px-4 py-2 break-words text-ink-2">{p.note ?? "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </ModalButton>
          <ModalButton
            size="lg"
            label={<HistoryLabel text={mb.histGames} count={data.games.length} limit={20} />}
            title={d.admin.content.games.memberGames}
            description={fmt(mb.latest, { n: data.games.length })}
          >
            <div className="divide-y divide-line">
              {data.games.map((g) => (
                <div key={g.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{g.game}</span>
                    <span className="block text-xs text-ink-3">
                      {g.product} · {formatDateTime(g.at, lang)} · {g.status}
                    </span>
                  </span>
                  <span className="text-right">
                    <Money satang={g.net} sign decimals="auto" className={g.net > 0 ? "font-semibold text-success" : "font-semibold"} />
                    <span className="tnum block text-xs text-ink-3">
                      <Money satang={g.bet} decimals="auto" /> → <Money satang={g.payout} decimals="auto" />
                    </span>
                  </span>
                </div>
              ))}
              {data.games.length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-3">{d.admin.content.games.noMemberGames}</p>}
            </div>
          </ModalButton>
          <ModalButton
            size="lg"
            label={<HistoryLabel text={mb.histAdjust} count={adjustments.length} limit={50} />}
            title={mb.adjustHistory}
            description={fmt(mb.latest, { n: adjustments.length })}
          >
            <div className="overflow-x-auto">
              {adjustments.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-ink-3">{mb.noAdjustments}</p>
              ) : (
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-ink-3">
                      <th className="px-4 py-2 font-medium">{mb.colTime}</th>
                      <th className="px-4 py-2 font-medium">{mb.colStaff}</th>
                      <th className="px-4 py-2 text-right font-medium">{mb.colAmount}</th>
                      <th className="px-4 py-2 text-right font-medium">{mb.colBalance}</th>
                      <th className="px-4 py-2 font-medium">{mb.colReason}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {adjustments.map((a) => (
                      <tr key={a.id} className="align-top">
                        <td className="tnum px-4 py-2 whitespace-nowrap text-ink-2">{formatDateTime(a.created_at, lang)}</td>
                        <td className="px-4 py-2">{a.staff ?? "-"}</td>
                        <td className="px-4 py-2 text-right">
                          <Money satang={a.amount} sign className={a.amount > 0 ? "font-semibold text-success" : "font-semibold text-danger"} />
                        </td>
                        <td className="tnum px-4 py-2 text-right whitespace-nowrap text-ink-2">
                          <Money satang={a.before} /> → <Money satang={a.balance_after} />
                        </td>
                        <td className="px-4 py-2 break-words text-ink-2">{a.note ?? "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </ModalButton>
        </div>
      </section>
    </>
  );
}

/** A history button's label: the name and how many rows were loaded ("20+" when the list is full). */
function HistoryLabel({ text, count, limit }: { text: string; count: number; limit: number }) {
  return (
    <>
      {text}
      <span className="tnum rounded-full bg-panel px-2 text-xs text-ink-2">{count >= limit ? `${limit}+` : count}</span>
    </>
  );
}

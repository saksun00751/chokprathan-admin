/**
 * What staff see on the "what's new" page: one line per change. For each change people can notice,
 * add an item here and its line under `admin.ops.whatsNew.items` in every language. Technical notes
 * belong in CHANGELOG.md.
 */
import type { Permission } from "./permissions";

/** The member site, then the back office. */
export const AREAS = ["member", "admin"] as const;
export const KINDS = ["added", "changed", "removed"] as const;
export type Area = (typeof AREAS)[number];
export type Kind = (typeof KINDS)[number];

export type WhatsNewKey =
  | "memberLottos" | "memberNames" | "memberYiki" | "memberNoYiki"
  | "bills" | "resultHistory" | "exposure" | "transactions" | "referrals" | "whatsNew" | "groupSwitch" | "nameEditor"
  | "resultEntry" | "menu" | "branding" | "imageCompress" | "profile" | "avatarMenu"
  | "staffPortrait" | "portraits" | "avatarConfirm" | "avatarButton" | "logoutConfirm"
  | "staffDelete" | "staffListAvatar" | "gameLogo" | "memberGameLogo"
  | "gameManage" | "gameLogoBulk" | "mobileMenu" | "gameSync" | "lineConnect" | "lineRecord" | "lineChats"
  | "gameCallbackUrl" | "gameSyncRetry" | "gameArchive" | "memberGameUser"
  | "memberList" | "memberPage" | "memberAdjust" | "memberTxActor" | "memberUnblock" | "memberDanger"
  | "memberGameLobby" | "memberGameIcon" | "gameIcon" | "gameIconBulk"
  | "memberGameTiles" | "memberGameTab" | "memberOpenBrowser" | "memberGameLanguage"
  | "memberCheckin" | "memberCheckinHome" | "checkinSettings" | "checkinDepositSwitch"
  | "memberShop" | "shopSettings" | "activitySaveEach"
  | "memberHomeTidy" | "memberCheckinCards"
  | "drawTimeHint" | "apiLink" | "apiResults" | "apiRefetchWhy" | "apiGov" | "apiAutoPay" | "govTwoBoxes" | "memberNoThrees" | "lottoLinksPage" | "laosApi" | "resultsQueue" | "historyApi" | "autoPayControl" | "lineAlerts" | "recheckDay" | "payoutApproval" | "payoutNoWinners" | "roundsEnteredBy" | "roundsNewestFirst" | "apiWaitingOpen" | "billDrawTime" | "roundResultHistory" | "weeklyCashback" | "weeklyCashbackReport";

export interface WhatsNewItem {
  key: WhatsNewKey;
  area: Area;
  kind: Kind;
  /** The back-office page it is about, offered only to staff who may open it. */
  link?: { href: string; need: Permission };
}

export interface Release {
  /** "YYYY-MM-DD" */
  day: string;
  items: WhatsNewItem[];
}

/** Newest first. */
export const RELEASES: readonly Release[] = [
  {
    day: "2026-12-09",
    items: [
      { key: "roundResultHistory", area: "admin", kind: "added", link: { href: "/rounds", need: "rounds.view" } },
      { key: "billDrawTime", area: "admin", kind: "changed", link: { href: "/bills", need: "members.view" } },
      { key: "apiWaitingOpen", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "roundsNewestFirst", area: "admin", kind: "changed", link: { href: "/rounds", need: "rounds.view" } },
      { key: "roundsEnteredBy", area: "admin", kind: "added", link: { href: "/rounds", need: "rounds.view" } },
      { key: "payoutNoWinners", area: "admin", kind: "changed", link: { href: "/payout-approvals", need: "rounds.result" } },
      { key: "weeklyCashbackReport", area: "admin", kind: "added", link: { href: "/reports", need: "reports.view" } },
      { key: "weeklyCashback", area: "admin", kind: "changed" },
      { key: "payoutApproval", area: "admin", kind: "added", link: { href: "/payout-approvals", need: "rounds.result" } },
    ],
  },
  {
    day: "2026-12-08",
    items: [
      { key: "recheckDay", area: "admin", kind: "changed" },
      { key: "lineAlerts", area: "admin", kind: "added", link: { href: "/lotto-links", need: "lottos.manage" } },
      { key: "autoPayControl", area: "admin", kind: "added", link: { href: "/lotto-links", need: "lottos.manage" } },
      { key: "historyApi", area: "admin", kind: "changed", link: { href: "/result-history", need: "rounds.view" } },
      { key: "resultsQueue", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "laosApi", area: "admin", kind: "added", link: { href: "/lotto-links", need: "lottos.manage" } },
      { key: "lottoLinksPage", area: "admin", kind: "added", link: { href: "/lotto-links", need: "lottos.manage" } },
      { key: "apiAutoPay", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "govTwoBoxes", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "memberNoThrees", area: "member", kind: "removed" },
    ],
  },
  {
    day: "2026-12-05",
    items: [
      { key: "apiResults", area: "admin", kind: "added", link: { href: "/results", need: "rounds.result" } },
      { key: "apiLink", area: "admin", kind: "added", link: { href: "/lottos", need: "lottos.manage" } },
      { key: "apiGov", area: "admin", kind: "added", link: { href: "/lottos", need: "lottos.manage" } },
      { key: "apiRefetchWhy", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "drawTimeHint", area: "admin", kind: "added", link: { href: "/lottos", need: "lottos.manage" } },
    ],
  },
  {
    day: "2026-12-03",
    items: [
      { key: "memberCheckinCards", area: "member", kind: "changed" },
      { key: "memberHomeTidy", area: "member", kind: "changed" },
      { key: "memberShop", area: "member", kind: "added" },
      { key: "shopSettings", area: "admin", kind: "added", link: { href: "/activities", need: "promotions.manage" } },
      { key: "activitySaveEach", area: "admin", kind: "changed", link: { href: "/activities", need: "promotions.manage" } },
      { key: "checkinDepositSwitch", area: "admin", kind: "added", link: { href: "/activities", need: "promotions.manage" } },
      { key: "memberCheckinHome", area: "member", kind: "added" },
      { key: "memberCheckin", area: "member", kind: "added" },
      { key: "checkinSettings", area: "admin", kind: "added", link: { href: "/activities", need: "promotions.manage" } },
      { key: "memberGameLanguage", area: "member", kind: "changed" },
      { key: "memberGameTiles", area: "member", kind: "changed" },
      { key: "memberGameTab", area: "member", kind: "changed" },
      { key: "memberOpenBrowser", area: "member", kind: "added" },
      { key: "memberGameLobby", area: "member", kind: "changed" },
      { key: "memberGameIcon", area: "member", kind: "added" },
      { key: "gameIcon", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
      { key: "gameIconBulk", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
      { key: "memberList", area: "admin", kind: "changed", link: { href: "/members", need: "members.view" } },
      { key: "memberPage", area: "admin", kind: "changed" },
      { key: "memberAdjust", area: "admin", kind: "changed" },
      { key: "memberTxActor", area: "admin", kind: "added" },
      { key: "memberUnblock", area: "admin", kind: "added" },
      { key: "memberDanger", area: "admin", kind: "changed" },
      { key: "memberGameUser", area: "admin", kind: "added" },
      { key: "gameArchive", area: "admin", kind: "changed" },
      { key: "gameCallbackUrl", area: "admin", kind: "added" },
      { key: "gameSyncRetry", area: "admin", kind: "changed" },
      { key: "lineConnect", area: "admin", kind: "added" },
      { key: "lineRecord", area: "admin", kind: "added" },
      { key: "lineChats", area: "admin", kind: "added", link: { href: "/chats", need: "chats.view" } },
    ],
  },
  {
    day: "2026-11-30",
    items: [
      { key: "memberGameLogo", area: "member", kind: "added" },
      { key: "gameLogo", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
      { key: "gameManage", area: "admin", kind: "changed", link: { href: "/games", need: "games.manage" } },
      { key: "gameLogoBulk", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
      { key: "mobileMenu", area: "admin", kind: "changed" },
      { key: "gameSync", area: "admin", kind: "added", link: { href: "/games", need: "games.manage" } },
    ],
  },
  {
    day: "2026-11-28",
    items: [
      { key: "staffPortrait", area: "admin", kind: "added", link: { href: "/staff", need: "staff.manage" } },
      { key: "portraits", area: "admin", kind: "changed" },
      { key: "avatarConfirm", area: "admin", kind: "changed" },
      { key: "avatarButton", area: "admin", kind: "changed" },
      { key: "logoutConfirm", area: "admin", kind: "changed" },
      { key: "staffDelete", area: "admin", kind: "added", link: { href: "/staff", need: "staff.manage" } },
      { key: "staffListAvatar", area: "admin", kind: "changed", link: { href: "/staff", need: "staff.manage" } },
    ],
  },
  {
    day: "2026-11-27",
    items: [
      { key: "memberLottos", area: "member", kind: "added" },
      { key: "memberNames", area: "member", kind: "changed" },
      { key: "memberYiki", area: "member", kind: "changed" },
      { key: "memberNoYiki", area: "member", kind: "removed" },
      { key: "bills", area: "admin", kind: "added", link: { href: "/bills", need: "members.view" } },
      { key: "resultHistory", area: "admin", kind: "added", link: { href: "/result-history", need: "rounds.view" } },
      { key: "exposure", area: "admin", kind: "added", link: { href: "/exposure", need: "risk.manage" } },
      { key: "transactions", area: "admin", kind: "added", link: { href: "/transactions", need: "finance.view" } },
      { key: "referrals", area: "admin", kind: "added", link: { href: "/referrals", need: "members.view" } },
      { key: "whatsNew", area: "admin", kind: "added" },
      { key: "groupSwitch", area: "admin", kind: "added", link: { href: "/lottos", need: "lottos.manage" } },
      { key: "nameEditor", area: "admin", kind: "added", link: { href: "/lottos", need: "lottos.manage" } },
      { key: "resultEntry", area: "admin", kind: "changed", link: { href: "/results", need: "rounds.result" } },
      { key: "menu", area: "admin", kind: "changed" },
      { key: "branding", area: "admin", kind: "added", link: { href: "/branding", need: "settings.manage" } },
      { key: "imageCompress", area: "admin", kind: "changed" },
      { key: "profile", area: "admin", kind: "added" },
      { key: "avatarMenu", area: "admin", kind: "changed" },
    ],
  },
];

/** In the order of AREAS and KINDS, without empty parts. */
export function byAreaAndKind<T extends { area: Area; kind: Kind }>(items: readonly T[]) {
  return AREAS.map((area) => ({
    area,
    kinds: KINDS.map((kind) => ({ kind, items: items.filter((i) => i.area === area && i.kind === kind) })).filter((k) => k.items.length > 0),
  })).filter((a) => a.kinds.length > 0);
}

import { addDays, dayKey, dayStartMs } from "@/core/rules/time";
import type { PointRule } from "./points";

/**
 * Activities members play with their points to win credit: a lucky wheel and a guess of the
 * bottom two digits of a lottery round. Credit won carries a turnover requirement (like a promotion
 * bonus) so depositing and withdrawing just to farm points does not pay.
 */

/** Chances are whole basis points: 10,000 = 100%. */
export const CHANCE_TOTAL = 10_000;

export interface WheelPrize {
  /** satang; 0 = "try again" */
  amount: number;
  /** out of CHANCE_TOTAL */
  chance: number;
}

export interface WheelSettings {
  enabled: boolean;
  /** points per spin */
  cost: number;
  /** spins per member per day; 0 = no limit */
  dailyLimit: number;
  prizes: WheelPrize[];
  /** turnover multiple on credit won */
  turnoverX: number;
  /** credit paid by the wheel per day (satang); 0 = no cap */
  dailyBudget: number;
}

export interface GuessSettings {
  enabled: boolean;
  /** points per number guessed */
  cost: number;
  /** satang per correct guess */
  prize: number;
  /** numbers per member per round */
  maxPerRound: number;
  /** credit paid per round (satang), split evenly when winners would exceed it; 0 = no cap */
  roundBudget: number;
  turnoverX: number;
  /** lotteries whose rounds can be guessed */
  lottoIds: number[];
}

export const CHECKIN_DAYS = 7;

export interface CheckinSettings {
  enabled: boolean;
  /** points for days 1 to 7 of the streak */
  rewards: number[];
  /** off = any member may check in, whatever came in */
  requireDeposit: boolean;
  /** money that came in during the last N days (today included) counts */
  withinDays: number;
  /** satang that must have come in during that window */
  minDeposit: number;
}

export const SHOP_MAX_ITEMS = 12;

export interface ShopItem {
  /** stays with the package when staff reorder or delete others */
  id: string;
  points: number;
  /** satang */
  credit: number;
  /** redemptions of this package per day, all members; 0 = no limit */
  perDay: number;
  active: boolean;
}

export interface ShopSettings {
  enabled: boolean;
  items: ShopItem[];
  /** turnover multiple on credit redeemed */
  turnoverX: number;
  /** credit paid by the shop per day (satang); 0 = no cap */
  dailyBudget: number;
  /** redemptions per member per day; 0 = no limit */
  perMemberDaily: number;
  requireDeposit: boolean;
  withinDays: number;
  /** satang */
  minDeposit: number;
}

export interface ActivitySettings {
  wheel: WheelSettings;
  guess: GuessSettings;
  checkin: CheckinSettings;
  shop: ShopSettings;
}

/** The recommended setup, switched off until the owner turns it on. */
export const DEFAULT_ACTIVITIES: ActivitySettings = {
  wheel: {
    enabled: false,
    cost: 10,
    dailyLimit: 5,
    prizes: [
      { amount: 0, chance: 3000 },
      { amount: 5_00, chance: 3500 },
      { amount: 10_00, chance: 2000 },
      { amount: 20_00, chance: 1000 },
      { amount: 50_00, chance: 400 },
      { amount: 200_00, chance: 90 },
      { amount: 1_000_00, chance: 10 },
    ],
    turnoverX: 1,
    dailyBudget: 0,
  },
  guess: { enabled: false, cost: 5, prize: 300_00, maxPerRound: 10, roundBudget: 0, turnoverX: 1, lottoIds: [] },
  checkin: { enabled: false, rewards: [1, 1, 1, 1, 1, 1, 4], requireDeposit: true, withinDays: 7, minDeposit: 300_00 },
  shop: {
    enabled: false,
    items: [
      { id: "p50", points: 50, credit: 30_00, perDay: 0, active: true },
      { id: "p100", points: 100, credit: 70_00, perDay: 0, active: true },
      { id: "p200", points: 200, credit: 150_00, perDay: 0, active: true },
      { id: "p500", points: 500, credit: 400_00, perDay: 0, active: true },
    ],
    turnoverX: 1,
    dailyBudget: 5_000_00,
    perMemberDaily: 3,
    requireDeposit: true,
    withinDays: 30,
    minDeposit: 100_00,
  },
};

/** The slot a roll in [0, CHANCE_TOTAL) lands on. */
export function pickPrize(prizes: WheelPrize[], roll: number): number {
  let acc = 0;
  for (let i = 0; i < prizes.length; i++) {
    acc += prizes[i].chance;
    if (roll < acc) return i;
  }
  return prizes.length - 1;
}

/** Average credit paid per spin, in satang. */
export const wheelAverage = (prizes: WheelPrize[]) => Math.round(prizes.reduce((sum, p) => sum + p.amount * p.chance, 0) / CHANCE_TOTAL);

/**
 * An average payout as a share of the deposits that earned the points it costs: with "฿100 → 1 point",
 * a 10-point spin stands for ฿1,000 deposited. Null when points are off.
 */
export function returnShare(average: number, cost: number, rule: PointRule): number | null {
  if (!rule.enabled || rule.points <= 0 || rule.every <= 0 || cost <= 0) return null;
  return average / ((cost * rule.every) / rule.points);
}

/**
 * The slot actually paid when only `remaining` satang of the day's budget is left (null = no cap):
 * the drawn one if affordable, else the largest affordable prize, else the first "try again".
 */
export function affordableSlot(prizes: WheelPrize[], slot: number, remaining: number | null): number {
  if (remaining === null || prizes[slot].amount <= remaining) return slot;
  let best = -1;
  for (let i = 0; i < prizes.length; i++) if (prizes[i].amount <= remaining && (best < 0 || prizes[i].amount > prizes[best].amount)) best = i;
  return best >= 0 ? best : slot;
}

const whole = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

export function wheelProblem(w: WheelSettings): "cost" | "limit" | "prizes" | "chances" | "turnover" | "budget" | null {
  if (!whole(w.cost, 1, 100_000)) return "cost";
  if (!whole(w.dailyLimit, 0, 1_000)) return "limit";
  if (!Array.isArray(w.prizes) || w.prizes.length < 2 || w.prizes.length > 12) return "prizes";
  if (w.prizes.some((p) => !whole(p.amount, 0, 1_000_000_00) || !whole(p.chance, 0, CHANCE_TOTAL))) return "prizes";
  if (w.prizes.reduce((s, p) => s + p.chance, 0) !== CHANCE_TOTAL) return "chances";
  if (!whole(w.turnoverX, 0, 50)) return "turnover";
  if (!whole(w.dailyBudget, 0, 1_000_000_000_00)) return "budget";
  return null;
}

export function guessProblem(g: GuessSettings): "cost" | "prize" | "limit" | "budget" | "turnover" | "lottos" | null {
  if (!whole(g.cost, 1, 100_000)) return "cost";
  if (!whole(g.prize, 1_00, 1_000_000_00)) return "prize";
  if (!whole(g.maxPerRound, 1, 100)) return "limit";
  if (!whole(g.roundBudget, 0, 1_000_000_000_00)) return "budget";
  if (!whole(g.turnoverX, 0, 50)) return "turnover";
  if (!Array.isArray(g.lottoIds) || g.lottoIds.some((id) => !whole(id, 1, 2_147_483_647))) return "lottos";
  if (g.enabled && g.lottoIds.length === 0) return "lottos";
  return null;
}

/** Each winner's credit: the prize, or an even split of the round budget when that would be passed. */
export function guessPayout(prize: number, winners: number, budget: number): number {
  if (winners <= 0) return 0;
  if (budget > 0 && prize * winners > budget) return Math.floor(budget / winners);
  return prize;
}

export const isGuessNumber = (v: unknown): v is string => typeof v === "string" && /^\d{2}$/.test(v);

/* ---------- daily check-in ---------- */

/** Which day of the 7-day streak today is, from the member's latest check-in. */
export function checkinDay(last: { dayKey: string; streakDay: number } | null, today: string): { claimed: boolean; day: number } {
  if (last?.dayKey === today) return { claimed: true, day: last.streakDay };
  if (last && last.dayKey === addDays(today, -1)) return { claimed: false, day: (last.streakDay % CHECKIN_DAYS) + 1 };
  return { claimed: false, day: 1 };
}

/** Start of the window whose incoming money counts. */
export const checkinSince = (now: number, withinDays: number) => dayStartMs(addDays(dayKey(now), -(withinDays - 1)));

/** Satang still to come in before this member may check in; 0 when nothing is asked for. */
export const checkinMissing = (c: Pick<CheckinSettings, "requireDeposit" | "minDeposit">, deposited: number) =>
  c.requireDeposit ? Math.max(0, c.minDeposit - deposited) : 0;

export function checkinProblem(c: CheckinSettings): "rewards" | "days" | "deposit" | null {
  if (!Array.isArray(c.rewards) || c.rewards.length !== CHECKIN_DAYS || c.rewards.some((p) => !whole(p, 1, 1_000))) return "rewards";
  if (!c.requireDeposit) return null;
  if (!whole(c.withinDays, 1, 90)) return "days";
  if (!whole(c.minDeposit, 1_00, 1_000_000_00)) return "deposit";
  return null;
}

/**
 * What a full streak is worth if its points all go on the wheel, and that as a share of the deposits
 * it asks for over those 7 days.
 */
export function checkinEstimate(c: CheckinSettings, wheel: WheelSettings): { points: number; credit: number; share: number | null } {
  const points = c.rewards.reduce((s, p) => s + p, 0);
  const credit = wheel.cost > 0 ? Math.round((points / wheel.cost) * wheelAverage(wheel.prizes)) : 0;
  const needed = c.requireDeposit && c.withinDays > 0 ? (c.minDeposit * CHECKIN_DAYS) / c.withinDays : 0;
  return { points, credit, share: needed > 0 ? credit / needed : null };
}

/* ---------- point shop ---------- */

/** Whether a package pays more per point than the wheel does on average, so nobody would spin. */
export const beatsWheel = (item: Pick<ShopItem, "points" | "credit">, wheel: WheelSettings) =>
  item.points > 0 && wheel.cost > 0 && item.credit / item.points > wheelAverage(wheel.prizes) / wheel.cost;

export type RedeemBlock = { code: "deposit" | "points"; short: number } | { code: "limit" | "stock" | "budget" };

/** What a member has done and what the shop has paid today, as far as one package cares. */
export interface RedeemFacts {
  points: number;
  mineToday: number;
  /** of this package, all members */
  soldToday: number;
  /** satang, the whole shop */
  paidToday: number;
  /** satang that came in during the deposit window */
  deposited: number;
}

/** Why this member cannot redeem this package now, or null. The server and the screen both ask here. */
export function redeemBlock(shop: ShopSettings, item: ShopItem, f: RedeemFacts): RedeemBlock | null {
  const short = checkinMissing(shop, f.deposited);
  if (short > 0) return { code: "deposit", short };
  if (shop.perMemberDaily > 0 && f.mineToday >= shop.perMemberDaily) return { code: "limit" };
  if (item.perDay > 0 && f.soldToday >= item.perDay) return { code: "stock" };
  if (shop.dailyBudget > 0 && f.paidToday + item.credit > shop.dailyBudget) return { code: "budget" };
  if (f.points < item.points) return { code: "points", short: item.points - f.points };
  return null;
}

export const isShopId = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9]{1,16}$/.test(v);

export function shopProblem(s: ShopSettings): "items" | "ids" | "empty" | "turnover" | "budget" | "limit" | "days" | "deposit" | null {
  if (!Array.isArray(s.items) || s.items.length > SHOP_MAX_ITEMS) return "items";
  if (s.items.some((i) => !isShopId(i.id)) || new Set(s.items.map((i) => i.id)).size !== s.items.length) return "ids";
  if (s.items.some((i) => !whole(i.points, 1, 1_000_000) || !whole(i.credit, 1_00, 1_000_000_00) || !whole(i.perDay, 0, 100_000))) return "items";
  if (s.enabled && !s.items.some((i) => i.active)) return "empty";
  if (!whole(s.turnoverX, 0, 50)) return "turnover";
  if (!whole(s.dailyBudget, 0, 1_000_000_000_00)) return "budget";
  if (!whole(s.perMemberDaily, 0, 100)) return "limit";
  if (!s.requireDeposit) return null;
  if (!whole(s.withinDays, 1, 90)) return "days";
  if (!whole(s.minDeposit, 1_00, 1_000_000_00)) return "deposit";
  return null;
}

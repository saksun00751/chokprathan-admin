/**
 * One activity's settings as the back office page sends them. Each activity is saved on its own, so
 * the input is read and checked one at a time. Nothing here is trusted: only known fields are kept,
 * as numbers and booleans.
 */
import {
  checkinProblem,
  guessProblem,
  shopProblem,
  wheelProblem,
  type ActivitySettings,
  type CheckinSettings,
  type GuessSettings,
  type ShopSettings,
  type WheelSettings,
} from "./activities";

export type ActivityKind = keyof ActivitySettings;
export type ActivityInput = { [K in ActivityKind]: { kind: K; value: ActivitySettings[K] } }[ActivityKind];

type Raw = Record<string, unknown>;
const object = (v: unknown): Raw => (typeof v === "object" && v !== null ? (v as Raw) : {});
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);

const readers: { [K in ActivityKind]: (v: Raw, lottoIds: Set<number>) => ActivitySettings[K] } = {
  wheel: (w): WheelSettings => ({
    enabled: !!w.enabled,
    cost: Number(w.cost),
    dailyLimit: Number(w.dailyLimit),
    turnoverX: Number(w.turnoverX),
    dailyBudget: Number(w.dailyBudget),
    prizes: list(w.prizes, 13).map((p) => ({ amount: Number(object(p).amount), chance: Number(object(p).chance) })),
  }),
  guess: (g, lottoIds): GuessSettings => ({
    enabled: !!g.enabled,
    cost: Number(g.cost),
    prize: Number(g.prize),
    maxPerRound: Number(g.maxPerRound),
    roundBudget: Number(g.roundBudget),
    turnoverX: Number(g.turnoverX),
    lottoIds: [...new Set(list(g.lottoIds, 500).map(Number))].filter((id) => lottoIds.has(id)),
  }),
  checkin: (c): CheckinSettings => ({
    enabled: !!c.enabled,
    rewards: list(c.rewards, 8).map(Number),
    // Anything but an explicit "off" keeps the condition.
    requireDeposit: c.requireDeposit !== false,
    withinDays: Number(c.withinDays),
    minDeposit: Number(c.minDeposit),
  }),
  shop: (s): ShopSettings => ({
    enabled: !!s.enabled,
    // One more than allowed is kept, so too many is reported rather than silently cut.
    items: list(s.items, 13).map((i) => {
      const item = object(i);
      return { id: String(item.id ?? ""), points: Number(item.points), credit: Number(item.credit), perDay: Number(item.perDay), active: !!item.active };
    }),
    turnoverX: Number(s.turnoverX),
    dailyBudget: Number(s.dailyBudget),
    perMemberDaily: Number(s.perMemberDaily),
    requireDeposit: s.requireDeposit !== false,
    withinDays: Number(s.withinDays),
    minDeposit: Number(s.minDeposit),
  }),
};

export function readActivity(kind: unknown, input: unknown, lottoIds: Set<number>): ActivityInput | null {
  if (typeof kind !== "string" || !Object.hasOwn(readers, kind) || typeof input !== "object" || input === null) return null;
  const k = kind as ActivityKind;
  return { kind: k, value: readers[k](input as Raw, lottoIds) } as ActivityInput;
}

export function activityProblem(a: ActivityInput): string | null {
  switch (a.kind) {
    case "wheel":
      return wheelProblem(a.value);
    case "guess":
      return guessProblem(a.value);
    case "checkin":
      return checkinProblem(a.value);
    case "shop":
      return shopProblem(a.value);
  }
}

import { describe, expect, test } from "vitest";
import { DEFAULT_ACTIVITIES, affordableSlot, checkinDay, checkinEstimate, checkinMissing, checkinProblem, checkinSince, guessPayout, guessProblem, pickPrize, returnShare, wheelAverage, wheelProblem } from "./activities";
import { DEFAULT_POINT_RULE } from "./points";

const wheel = DEFAULT_ACTIVITIES.wheel;

describe("the lucky wheel", () => {
  test("a roll from 0 to 9,999 lands on the slot its chance covers", () => {
    const prizes = [
      { amount: 0, chance: 3000 },
      { amount: 5_00, chance: 7000 },
    ];
    expect(pickPrize(prizes, 0)).toBe(0);
    expect(pickPrize(prizes, 2999)).toBe(0);
    expect(pickPrize(prizes, 3000)).toBe(1);
    expect(pickPrize(prizes, 9999)).toBe(1);
  });

  test("the recommended prizes pay about ฿10.55 a spin, about 1% of the deposits that earned the points", () => {
    expect(wheelAverage(wheel.prizes)).toBe(10_55);
    expect(returnShare(wheelAverage(wheel.prizes), wheel.cost, DEFAULT_POINT_RULE)).toBeCloseTo(0.01055, 5);
  });

  test("once the day's budget runs low, a big prize drops to the largest one still affordable", () => {
    expect(affordableSlot(wheel.prizes, 6, null)).toBe(6);
    expect(affordableSlot(wheel.prizes, 6, 60_00)).toBe(4);
    expect(affordableSlot(wheel.prizes, 3, 3_00)).toBe(0);
  });

  test("settings: chances must add up to exactly 100%, with 2 to 12 slots", () => {
    expect(wheelProblem(wheel)).toBeNull();
    expect(wheelProblem({ ...wheel, prizes: wheel.prizes.slice(1) })).toBe("chances");
    expect(wheelProblem({ ...wheel, prizes: [{ amount: 5_00, chance: 10_000 }] })).toBe("prizes");
    expect(wheelProblem({ ...wheel, cost: 0 })).toBe("cost");
  });
});

describe("guess the bottom two digits", () => {
  test("every winner gets the prize, unless that would pass the round budget: then they split it", () => {
    expect(guessPayout(300_00, 3, 0)).toBe(300_00);
    expect(guessPayout(300_00, 3, 1_000_00)).toBe(300_00);
    expect(guessPayout(300_00, 10, 1_000_00)).toBe(100_00);
    expect(guessPayout(300_00, 0, 1_000_00)).toBe(0);
  });

  test("settings: switched on needs at least one lottery to guess on", () => {
    expect(guessProblem({ ...DEFAULT_ACTIVITIES.guess, enabled: true, lottoIds: [] })).toBe("lottos");
    expect(guessProblem({ ...DEFAULT_ACTIVITIES.guess, enabled: true, lottoIds: [3] })).toBeNull();
    expect(guessProblem({ ...DEFAULT_ACTIVITIES.guess, prize: 0 })).toBe("prize");
  });
});

describe("daily check-in", () => {
  const c = DEFAULT_ACTIVITIES.checkin;

  test("the streak moves on after yesterday, wraps after day 7, and restarts after a gap", () => {
    expect(checkinDay(null, "2026-12-03")).toEqual({ claimed: false, day: 1 });
    expect(checkinDay({ dayKey: "2026-12-02", streakDay: 3 }, "2026-12-03")).toEqual({ claimed: false, day: 4 });
    expect(checkinDay({ dayKey: "2026-12-02", streakDay: 7 }, "2026-12-03")).toEqual({ claimed: false, day: 1 });
    expect(checkinDay({ dayKey: "2026-12-01", streakDay: 3 }, "2026-12-03")).toEqual({ claimed: false, day: 1 });
    expect(checkinDay({ dayKey: "2026-11-30", streakDay: 2 }, "2026-12-01")).toEqual({ claimed: false, day: 3 });
    expect(checkinDay({ dayKey: "2026-12-03", streakDay: 5 }, "2026-12-03")).toEqual({ claimed: true, day: 5 });
  });

  test("the deposit window starts at Bangkok midnight and includes today", () => {
    const now = Date.UTC(2026, 11, 3, 5, 0); // 12:00 in Bangkok
    expect(checkinSince(now, 1)).toBe(Date.UTC(2026, 11, 2, 17, 0));
    expect(checkinSince(now, 7)).toBe(Date.UTC(2026, 10, 26, 17, 0));
  });

  test("settings: seven whole rewards, a window of 1 to 90 days, a deposit of at least ฿1", () => {
    expect(checkinProblem(c)).toBeNull();
    expect(checkinProblem({ ...c, rewards: [1, 1, 1] })).toBe("rewards");
    expect(checkinProblem({ ...c, rewards: [1, 1, 1, 1, 1, 1, 0] })).toBe("rewards");
    expect(checkinProblem({ ...c, withinDays: 0 })).toBe("days");
    expect(checkinProblem({ ...c, withinDays: 91 })).toBe("days");
    expect(checkinProblem({ ...c, minDeposit: 99 })).toBe("deposit");
  });

  test("the recommended rewards are worth one spin a week, about 3.5% of the deposit they ask for", () => {
    const e = checkinEstimate(c, DEFAULT_ACTIVITIES.wheel);
    expect(e.points).toBe(10);
    expect(e.credit).toBe(10_55);
    expect(e.share).toBeCloseTo(0.03517, 4);
    expect(checkinEstimate({ ...c, withinDays: 14 }, DEFAULT_ACTIVITIES.wheel).share).toBeCloseTo(0.07033, 4);
  });

  test("the deposit condition asks for what is still short, or nothing once switched off", () => {
    expect(c.requireDeposit).toBe(true);
    expect(checkinMissing(c, 0)).toBe(300_00);
    expect(checkinMissing(c, 299_00)).toBe(1_00);
    expect(checkinMissing(c, 500_00)).toBe(0);
    expect(checkinMissing({ ...c, requireDeposit: false }, 0)).toBe(0);
  });

  test("without the condition its two numbers are not checked, and there is no share of a deposit", () => {
    const open = { ...c, requireDeposit: false, withinDays: 0, minDeposit: 0 };
    expect(checkinProblem(open)).toBeNull();
    expect(checkinProblem({ ...open, rewards: [] })).toBe("rewards");
    expect(checkinEstimate({ ...c, requireDeposit: false }, DEFAULT_ACTIVITIES.wheel)).toEqual({ points: 10, credit: 10_55, share: null });
  });
});

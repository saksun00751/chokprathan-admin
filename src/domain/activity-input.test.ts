import { describe, expect, test } from "vitest";
import { DEFAULT_ACTIVITIES } from "./activities";
import { activityProblem, readActivity } from "./activity-input";

const lottos = new Set([3, 4]);

describe("one activity's settings as sent by the page", () => {
  test("reads only the activity asked for, and nothing for an unknown one", () => {
    expect(readActivity("wheel", DEFAULT_ACTIVITIES.wheel, lottos)).toEqual({ kind: "wheel", value: DEFAULT_ACTIVITIES.wheel });
    expect(readActivity("shop", DEFAULT_ACTIVITIES.shop, lottos)).toEqual({ kind: "shop", value: DEFAULT_ACTIVITIES.shop });
    expect(readActivity("checkin", DEFAULT_ACTIVITIES.checkin, lottos)).toEqual({ kind: "checkin", value: DEFAULT_ACTIVITIES.checkin });
    expect(readActivity("points", {}, lottos)).toBeNull();
    expect(readActivity("toString", {}, lottos)).toBeNull();
    expect(readActivity("wheel", null, lottos)).toBeNull();
  });

  test("drops fields it does not know and lotteries that do not exist", () => {
    const r = readActivity("guess", { ...DEFAULT_ACTIVITIES.guess, lottoIds: [3, 3, 99], extra: 1 }, lottos);
    expect(r?.value).toEqual({ ...DEFAULT_ACTIVITIES.guess, lottoIds: [3] });
  });

  test("a deposit condition stays on unless switched off outright", () => {
    const old = { ...DEFAULT_ACTIVITIES.checkin, requireDeposit: undefined };
    expect(readActivity("checkin", old, lottos)?.value).toMatchObject({ requireDeposit: true });
    expect(readActivity("shop", { ...DEFAULT_ACTIVITIES.shop, requireDeposit: false }, lottos)?.value).toMatchObject({ requireDeposit: false });
  });

  test("names what is wrong with that activity only", () => {
    expect(activityProblem(readActivity("wheel", { ...DEFAULT_ACTIVITIES.wheel, cost: 0 }, lottos)!)).toBe("cost");
    expect(activityProblem(readActivity("shop", { ...DEFAULT_ACTIVITIES.shop, enabled: true, items: [] }, lottos)!)).toBe("empty");
    expect(activityProblem(readActivity("checkin", DEFAULT_ACTIVITIES.checkin, lottos)!)).toBeNull();
  });
});

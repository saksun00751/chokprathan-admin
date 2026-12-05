import { describe, expect, test } from "vitest";
import { drawClock } from "./draw-time";

const weekly = (close: string) => ({ kind: "weekly" as const, days: [1], close });

describe("the time a result is due", () => {
  test("is the closing time plus the delay", () => {
    expect(drawClock(weekly("20:00"), 95)).toEqual({ time: "21:35", nextDay: false });
    expect(drawClock({ kind: "monthly", days: [1, 16], close: "15:30" }, 0)).toEqual({ time: "15:30", nextDay: false });
  });

  test("says when it falls on the next day", () => {
    expect(drawClock(weekly("23:59"), 36)).toEqual({ time: "00:35", nextDay: true });
    expect(drawClock(weekly("10:00"), 1440)).toEqual({ time: "10:00", nextDay: true });
  });

  test("follows the first round of a many-rounds day", () => {
    expect(drawClock({ kind: "interval", firstClose: "06:15", everyMin: 15, count: 88 }, 1)).toEqual({ time: "06:16", nextDay: false });
  });

  test("is unknown while the form holds no usable time or delay", () => {
    expect(drawClock(weekly(""), 20)).toBeNull();
    expect(drawClock(weekly("24:00"), 20)).toBeNull();
    expect(drawClock(weekly("10:00"), 1441)).toBeNull();
    expect(drawClock(weekly("10:00"), -1)).toBeNull();
  });
});

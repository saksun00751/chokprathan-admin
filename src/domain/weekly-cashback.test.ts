import { describe, expect, test } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { dueWeeks, rebateOf, weekOf, weekRange, WEEK_GRACE_MS } from "./weekly-cashback";

describe("weeks run Monday to Sunday in Bangkok time", () => {
  test("a Sunday night and a Monday morning are in different weeks", () => {
    expect(weekOf(bkkMs(2026, 12, 13, 23, 59, 59))).toBe("2026-12-07");
    expect(weekOf(bkkMs(2026, 12, 14, 0, 0, 0))).toBe("2026-12-14");
    expect(weekOf(bkkMs(2026, 12, 7))).toBe("2026-12-07");
  });
  test("the range is a whole week", () => {
    expect(weekRange("2026-12-07")).toEqual({ start: bkkMs(2026, 12, 7), end: bkkMs(2026, 12, 14) });
  });
  test("a week is due only after its grace", () => {
    const end = bkkMs(2026, 12, 14);
    expect(dueWeeks("2026-12-07", end + WEEK_GRACE_MS - 1)).toEqual([]);
    expect(dueWeeks("2026-12-07", end + WEEK_GRACE_MS)).toEqual(["2026-12-07"]);
    expect(dueWeeks("2026-12-07", bkkMs(2026, 12, 29))).toEqual(["2026-12-07", "2026-12-14", "2026-12-21"]);
  });
});

describe("rebateOf", () => {
  test("pays a share of a lost week, rounded down, and nothing for a week that was not lost", () => {
    expect(rebateOf(60_000, 1000)).toBe(6000);
    expect(rebateOf(999, 500)).toBe(49);
    expect(rebateOf(0, 500)).toBe(0);
    expect(rebateOf(-5000, 500)).toBe(0);
    expect(rebateOf(60_000, 0)).toBe(0);
  });
});

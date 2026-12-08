import { describe, expect, test } from "vitest";
import { linkState } from "./link-board";

const daily = { format: "standard" as const, schedule: { kind: "weekly" as const }, group: "daily", autoResult: false };

describe("where a lottery sits on the result-API page", () => {
  test("by its saved link", () => {
    expect(linkState(daily, { enabled: true })).toBe("linked");
    expect(linkState(daily, { enabled: false })).toBe("off");
    expect(linkState(daily, undefined)).toBe("unlinked");
  });
  test("a lottery of several rounds a day cannot be linked", () => {
    expect(linkState({ ...daily, schedule: { kind: "interval" } }, undefined)).toBe("notLinkable");
    expect(linkState({ ...daily, format: "laos4" }, undefined)).toBe("unlinked");
  });
  test("a saved link stays visible after the lottery changes, so it can be switched off", () => {
    expect(linkState({ ...daily, schedule: { kind: "interval" } }, { enabled: true })).toBe("linked");
  });
  test("a self-drawn game is not waiting for a link", () => {
    expect(linkState({ ...daily, group: "yiki", autoResult: true }, undefined)).toBe("notLinkable");
    expect(linkState({ ...daily, group: "yiki", autoResult: false }, undefined)).toBe("unlinked");
  });
});

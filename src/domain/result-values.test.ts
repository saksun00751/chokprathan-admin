import { describe, expect, test } from "vitest";
import { boxesOf, EMPTY_RESULT, fetchedKey, shownValues, type Fetched } from "./result-values";

const boxes = { top3: "025", bottom2: "58" };
const filled = { ...EMPTY_RESULT, ...boxes };
const fetched: Fetched = { number: "89025", under: "58", canceled: false, fetchedAt: 1, changed: false, latest: null };

describe("what a result form shows", () => {
  test("shows fetched numbers but does not send them until staff tick them", () => {
    expect(shownValues(undefined, boxes, false)).toEqual({ values: filled, source: "api", send: false });
    expect(shownValues(undefined, boxes, true)).toEqual({ values: filled, source: "api", send: true });
    expect(shownValues({ ...filled }, boxes, false)).toEqual({ values: filled, source: "api", send: false });
  });

  test("lets what staff typed win over the fetched numbers", () => {
    const typed = { ...filled, top3: "026" };
    expect(shownValues(typed, boxes, false)).toEqual({ values: typed, source: "edited", send: true });
  });

  test("is an ordinary form without fetched numbers", () => {
    expect(shownValues(undefined, null, false)).toEqual({ values: EMPTY_RESULT, source: "typed", send: true });
    expect(shownValues(filled, null, false)).toEqual({ values: filled, source: "typed", send: true });
  });

  test("fills only a standard lottery, and never a cancelled draw", () => {
    expect(boxesOf("standard", fetched)).toEqual(boxes);
    expect(boxesOf("laos4", fetched)).toBeNull();
    expect(boxesOf("standard", { ...fetched, canceled: true })).toBeNull();
    expect(boxesOf("standard", null)).toBeNull();
  });

  test("drops an earlier tick when the API changes its answer", () => {
    expect(fetchedKey({ ...fetched, changed: true })).not.toBe(fetchedKey(fetched));
    expect(fetchedKey({ ...fetched, number: "89026" })).not.toBe(fetchedKey(fetched));
    const changed = { ...fetched, changed: true, latest: { number: "89026", under: "58", canceled: false } };
    expect(fetchedKey({ ...changed, latest: { ...changed.latest, number: "89027" } })).not.toBe(fetchedKey(changed));
  });
});

describe("the government lottery form", () => {
  const gov: Fetched = { ...fetched, number: "272375", under: "83" };
  const part = boxesOf("thai_gov", gov);

  test("is filled in part", () => {
    expect(part).toEqual({ first6: "272375", bottom2: "83" });
    expect(shownValues(undefined, part, false)).toEqual({ values: { ...EMPTY_RESULT, first6: "272375", bottom2: "83" }, source: "api", send: false });
  });

  test("still needs the tick after staff type the threes the API does not have", () => {
    const typed = { ...EMPTY_RESULT, first6: "272375", bottom2: "83", f1: "123", f2: "456", b1: "789", b2: "012" };
    expect(shownValues(typed, part, false)).toEqual({ values: typed, source: "api", send: false });
    expect(shownValues(typed, part, true)).toEqual({ values: typed, source: "api", send: true });
  });

  test("counts as edited once a fetched number is changed", () => {
    const typed = { ...EMPTY_RESULT, first6: "272376", bottom2: "83" };
    expect(shownValues(typed, part, false)).toEqual({ values: typed, source: "edited", send: true });
  });
});

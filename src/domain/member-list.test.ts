import { expect, test } from "vitest";
import { memberListHref, parseMemberList } from "./member-list";

test("an empty address is the first page of everyone, newest first", () => {
  expect(parseMemberList({})).toEqual({ q: "", status: "all", sort: "joined", limit: 50, page: 1 });
});

test("unknown or repeated values fall back to the defaults", () => {
  expect(parseMemberList({ status: "x", sort: "id;drop", page: "-2", q: ["a", "b"] })).toEqual({ q: "", status: "all", sort: "joined", limit: 50, page: 1 });
  expect(parseMemberList({ page: "1.5" }).page).toBe(1);
});

test("the search is trimmed and capped", () => {
  expect(parseMemberList({ q: `  ${"a".repeat(60)} ` }).q).toBe("a".repeat(40));
});

test("links keep only what differs from the defaults", () => {
  const base = parseMemberList({});
  expect(memberListHref(base)).toBe("/members");
  expect(memberListHref({ ...base, q: "ก ข", status: "closed", sort: "balance", page: 3 })).toBe("/members?q=%E0%B8%81+%E0%B8%82&status=closed&sort=balance&page=3");
});

test("changing the filter or the order starts again at page 1", () => {
  const view = parseMemberList({ page: "4", sort: "bets" });
  expect(memberListHref(view, { status: "suspended" })).toBe("/members?status=suspended&sort=bets");
  expect(memberListHref(view, { page: 5 })).toBe("/members?sort=bets&page=5");
});

test("only the offered page sizes are accepted", () => {
  expect(parseMemberList({ limit: "100" }).limit).toBe(100);
  for (const limit of ["0", "5000", "-20", "20.0", "abc"]) expect(parseMemberList({ limit }).limit).toBe(50);
});

test("a new page size is kept in the address and starts again at page 1", () => {
  const view = parseMemberList({ page: "4" });
  expect(memberListHref(view, { limit: 20 })).toBe("/members?limit=20");
  expect(memberListHref({ ...view, limit: 20 }, { page: 2 })).toBe("/members?limit=20&page=2");
});

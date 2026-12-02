import { describe, expect, test } from "vitest";
import { chatsHref, pageNumbers, parseChatFilter } from "./line";

describe("the chat list's address", () => {
  test("starts at page 1 with 25 messages", () => {
    expect(parseChatFilter({})).toEqual({ search: "", page: 1, size: 25 });
  });

  test("reads the search, the page and an offered page size", () => {
    expect(parseChatFilter({ q: " สม ", page: "3", size: "100" })).toEqual({ search: "สม", page: 3, size: 100 });
  });

  test("ignores anything else", () => {
    for (const bad of [{ page: "0" }, { page: "-1" }, { page: "x" }, { size: "26" }, { size: "100000" }, { q: ["a", "b"] }]) {
      expect(parseChatFilter(bad)).toEqual({ search: "", page: 1, size: 25 });
    }
    expect(parseChatFilter({ q: "a".repeat(200) }).search).toHaveLength(100);
  });

  test("leaves the defaults out of links", () => {
    expect(chatsHref({ search: "", page: 1, size: 25 })).toBe("/chats");
    expect(chatsHref({ search: "a b", page: 2, size: 50 })).toBe("/chats?q=a+b&size=50&page=2");
  });
});

describe("the page numbers offered", () => {
  test("are all shown when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("keep the first, the last and those around the current page", () => {
    expect(pageNumbers(1, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageNumbers(10, 20)).toEqual([1, null, 9, 10, 11, null, 20]);
    expect(pageNumbers(20, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
  });
});

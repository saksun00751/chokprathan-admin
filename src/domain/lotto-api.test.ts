import { describe, expect, test } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { apiBoxes, autoInput, laosBoxes, changedRows, clockGap, latestOf, refetchOutcome, mayLink, parseApiDay, pickStores, standardBoxes, wantedDate } from "./lotto-api";

const entry = (en: string, result: unknown) => ({ en, th: "ก", time: "17:30", result });

describe("the result API", () => {
  test("reads entries, and skips only the broken ones", () => {
    const day = parseApiDay({
      status: true,
      data: [
        entry("xsthm", { number: "89025", under: "58", date: "2026-12-04", isCanceled: false }),
        entry("waiting", null),
        entry("off", { number: "N/A", under: "N/A", date: "2026-12-02", isCanceled: true }),
        entry("bad", { number: "12x", under: "5", date: "2026-12-04", isCanceled: false }),
        { th: "no slug" },
      ],
    })!;
    expect(day.map((e) => [e.slug, e.result?.number ?? null])).toEqual([["xsthm", "89025"], ["waiting", null], ["off", "N/A"], ["bad", null]]);
    expect(day[2].result?.canceled).toBe(true);
  });

  test("refuses an answer that is not a list", () => {
    expect(parseApiDay({ status: false })).toBeNull();
    expect(parseApiDay("down")).toBeNull();
  });

  test("fills the standard boxes from the last three digits and the bottom pair", () => {
    expect(standardBoxes("346", "63")).toEqual({ top3: "346", bottom2: "63" });
    expect(standardBoxes("2246", "73")).toEqual({ top3: "246", bottom2: "73" });
    expect(standardBoxes("89025", "58")).toEqual({ top3: "025", bottom2: "58" });
    expect(standardBoxes("8980716", "07")).toEqual({ top3: "716", bottom2: "07" });
    expect(standardBoxes("N/A", "N/A")).toBeNull();
    expect(standardBoxes("12", "34")).toBeNull();
  });

  test("asks for the Bangkok day of the draw, moved by the link's offset", () => {
    expect(wantedDate(bkkMs(2026, 12, 4, 17, 35), 0)).toBe("2026-12-04");
    expect(wantedDate(bkkMs(2026, 12, 5, 0, 35), -1)).toBe("2026-12-04");
  });

  test("measures the gap between two clock times around midnight", () => {
    expect(clockGap("17:30", "17:35")).toBe(5);
    expect(clockGap("23:50", "00:10")).toBe(20);
    expect(clockGap("x", "00:10")).toBeNull();
  });

  test("links only lotteries it can fill that draw once a day", () => {
    expect(mayLink("standard", "weekly")).toBe(true);
    expect(mayLink("standard", "interval")).toBe(false);
    expect(mayLink("laos4", "weekly")).toBe(true);
    expect(mayLink("laos4", "interval")).toBe(false);
    expect(mayLink("thai_gov", "monthly")).toBe(true);
    expect(mayLink("thai_gov", "interval")).toBe(false);
  });
});

const drawn = (number: string, under: string, date = "2026-12-04", canceled = false) => [{ slug: "a", th: "ก", time: "17:30", result: { number, under, date, canceled } }];
const wait = [{ round_id: 7, draw_at: bkkMs(2026, 12, 4, 17, 35), slug: "a", day_offset: 0 }];

describe("what a fetched day changes", () => {
  test("stores only the entry of the wanted date", () => {
    expect(pickStores(wait, "2026-12-04", drawn("89025", "58"))).toEqual([{ roundId: 7, slug: "a", number: "89025", under: "58", canceled: false }]);
    expect(pickStores(wait, "2026-12-04", drawn("89025", "58", "2026-12-03"))).toEqual([]);
    expect(pickStores(wait, "2026-12-03", drawn("89025", "58", "2026-12-03"))).toEqual([]);
    expect(pickStores(wait, "2026-12-04", [])).toEqual([]);
  });

  test("stores a cancelled draw without digits", () => {
    expect(pickStores(wait, "2026-12-04", drawn("N/A", "N/A", "2026-12-04", true))).toEqual([{ roundId: 7, slug: "a", number: null, under: null, canceled: true }]);
  });

  test("notices a different number, and a cancellation that turned into a number", () => {
    const kept = [{ round_id: 7, slug: "a", number: "89025", under_digits: "58", canceled: 0 }];
    expect(changedRows(kept, "2026-12-04", drawn("89025", "58"))).toEqual([]);
    expect(changedRows(kept, "2026-12-04", drawn("89026", "58"))).toEqual([{ roundId: 7, slug: "a" }]);
    expect(changedRows(kept, "2026-12-04", drawn("N/A", "N/A", "2026-12-04", true))).toEqual([{ roundId: 7, slug: "a" }]);
    const off = [{ round_id: 7, slug: "a", number: null, under_digits: null, canceled: 1 }];
    expect(changedRows(off, "2026-12-04", drawn("89025", "58"))).toEqual([{ roundId: 7, slug: "a" }]);
    expect(changedRows(off, "2026-12-04", drawn("N/A", "N/A", "2026-12-04", true))).toEqual([]);
    expect(changedRows(kept, "2026-12-04", drawn("11111", "11", "2026-12-03"))).toEqual([]);
  });
});

describe("the answer kept after a change", () => {
  const raw = (result: unknown) => JSON.stringify(entry("a", result));

  test("gives the numbers the API says now", () => {
    expect(latestOf(raw({ number: "89026", under: "58", date: "2026-12-04", isCanceled: false }))).toEqual({ number: "89026", under: "58", canceled: false });
    expect(latestOf(raw({ number: "N/A", under: "N/A", date: "2026-12-04", isCanceled: true }))).toEqual({ number: null, under: null, canceled: true });
  });

  test("is unknown when nothing readable was kept", () => {
    for (const bad of [null, "{}", "not json", "null", raw({ number: "x" })]) expect(latestOf(bad)).toBeNull();
  });
});

describe("what \"fetch again\" tells staff", () => {
  const base = { linked: 1, waiting: 0, calls: 0, stored: 0 };

  test("says why nothing new came", () => {
    expect(refetchOutcome({ ...base, linked: 0 })).toBe("noLinks");
    expect(refetchOutcome(base)).toBe("noRounds");
    expect(refetchOutcome({ ...base, waiting: 2, calls: 1 })).toBe("notOut");
    expect(refetchOutcome({ ...base, calls: 1 })).toBe("noNew");
  });

  test("counts what came", () => {
    expect(refetchOutcome({ ...base, waiting: 2, calls: 1, stored: 1 })).toBe("refetched");
  });
});

describe("the boxes the API can fill", () => {
  test("are the first prize and the bottom two of the government lottery, never its front or back threes", () => {
    expect(apiBoxes("thai_gov", "272375", "83")).toEqual({ first6: "272375", bottom2: "83" });
    for (const bad of ["72375", "1272375", "N/A"]) expect(apiBoxes("thai_gov", bad, "83")).toBeNull();
    expect(apiBoxes("thai_gov", "272375", "8")).toBeNull();
  });

  test("stay as before for the other formats", () => {
    expect(apiBoxes("standard", "89025", "58")).toEqual({ top3: "025", bottom2: "58" });
    expect(apiBoxes("laos4", "63882", "63")).toBeNull();
    expect(apiBoxes("laos4", "35169", "51")).toEqual({ top4: "5169" });
    expect(apiBoxes("laos4", "775683", "56")).toEqual({ top4: "5683" });
  });
});

describe("what the system pays on its own", () => {
  const drawn = { number: "89025", under: "58", canceled: false };
  test("a standard lottery takes the last three and the bottom two", () => {
    expect(autoInput("standard", drawn)).toEqual({ top3: "025", bottom2: "58" });
  });
  test("the government lottery takes its first prize and bottom two", () => {
    expect(autoInput("thai_gov", { number: "123456", under: "58", canceled: false })).toEqual({ first6: "123456", bottom2: "58" });
    expect(autoInput("thai_gov", drawn)).toBeNull();
  });
  test("a cancelled draw or a broken answer is left for staff", () => {
    expect(autoInput("standard", { number: null, under: null, canceled: true })).toBeNull();
    expect(autoInput("standard", { ...drawn, under: "5" })).toBeNull();
    expect(autoInput("laos4", drawn)).toBeNull();
    expect(autoInput("laos4", { number: "09125", under: "91", canceled: false })).toEqual({ top4: "9125" });
  });
});

describe("the four digits of a Lao lottery", () => {
  test("are the last four when they agree with the bottom two", () => {
    expect(laosBoxes("35169", "51")).toEqual({ top4: "5169" });
    expect(laosBoxes("09125", "91")).toEqual({ top4: "9125" });
  });
  test("are left to staff when the entry cuts its bottom two elsewhere", () => {
    expect(laosBoxes("05837", "05")).toBeNull();
    expect(laosBoxes("041328", "04")).toBeNull();
  });
  test("are never read from a broken answer", () => {
    for (const [n, u] of [["123", "12"], ["N/A", "N/A"], ["35169", "5"], ["12345678", "56"]]) expect(laosBoxes(n, u)).toBeNull();
  });
});

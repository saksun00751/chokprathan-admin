import { describe, expect, test } from "vitest";
import { compose, MAX_TEXT, markSent, recipients, SENT_KEEP_MS, unsent, type Alert } from "./result-alerts";

const a = (key: string, kind: Alert["kind"] = "held", line = key): Alert => ({ key, kind, line });

describe("unsent", () => {
  test("drops keys already sent and duplicates, most urgent first", () => {
    const out = unsent([a("held:1"), a("changed:2", "changed"), a("held:1"), a("held:3")], { "held:3": 1 });
    expect(out.map((x) => x.key)).toEqual(["changed:2", "held:1"]);
  });
});

describe("markSent", () => {
  test("adds the keys and forgets old ones", () => {
    const now = SENT_KEEP_MS * 2;
    expect(markSent({ old: 1, fresh: now - 1000 }, ["new"], now)).toEqual({ fresh: now - 1000, new: now });
  });
});

describe("compose", () => {
  test("a title and a line per alert", () => {
    expect(compose("T", "+{n}", [a("x"), a("y")])).toEqual({ text: "T\nx\ny", keys: ["x", "y"] });
  });

  test("stays within LINE's limit and counts what was cut", () => {
    const long = Array.from({ length: 100 }, (_, i) => a(`k${i}`, "held", "x".repeat(100)));
    const { text, keys } = compose("T", "+{n} more", long);
    expect(text.length).toBeLessThanOrEqual(MAX_TEXT);
    expect(text).toMatch(/\+\d+ more$/);
    expect(keys).toHaveLength(100);
  });
});

describe("recipients", () => {
  test("keeps well-formed user, group and room IDs once", () => {
    const u = "U" + "a".repeat(32);
    const c = "C" + "0".repeat(32);
    expect(recipients(`${u}, ${c} ${u} nonsense U123`)).toEqual([u, c]);
    expect(recipients(undefined)).toEqual([]);
  });
});

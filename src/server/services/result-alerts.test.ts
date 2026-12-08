import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { bkkMs } from "@/core/rules/time";
import { invalidate } from "@/server/cache";
import { run } from "@/server/db";
import { hasTestDb, resetDb } from "@/test/db";
import { lineAlertStatus, sendResultAlerts } from "./result-alerts";

const now = bkkMs(2026, 12, 4, 18, 0);
const USER = "U" + "1".repeat(32);

describe.skipIf(!hasTestDb)("LINE alerts about automatic results", () => {
  let pushed: { to: string; text: string }[];
  let fail: boolean;
  const fetcher = (async (_url: string, init: { body: string }) => {
    if (fail) return new Response("quota", { status: 429 });
    const body = JSON.parse(init.body) as { to: string; messages: { text: string }[] };
    pushed.push({ to: body.to, text: body.messages[0].text });
    return new Response("{}");
  }) as unknown as typeof fetch;

  beforeEach(async () => {
    vi.stubEnv("EXPALERT_API_KEY", "k");
    vi.stubEnv("LINE_ALERT_TOKEN", "t");
    vi.stubEnv("LINE_ALERT_TO", USER);
    await resetDb();
    for (const t of ["lotto_api_results", "lotto_api_sync", "rounds", "lottos"]) await run(`DELETE FROM ${t}`);
    await run("DELETE FROM system_status WHERE name LIKE 'line_alerts%' OR name = 'auto_pay_held'");
    pushed = [];
    fail = false;
    const lotto = (
      await run(
        `INSERT INTO lottos (slug, name, short_name, grp, format, schedule, rates, limits, risk)
         VALUES ('alerted', 'หวยทดสอบ', 'ทดสอบ', 'foreign', 'standard', '{"kind":"weekly","days":[1],"close":"17:00"}', '{}', '{}', '{}')`,
      )
    ).lastId;
    invalidate("lottos");
    const round = (await run("INSERT INTO rounds (lotto_id, day_key, opens_at, closes_at, draw_at) VALUES (?, '2026-12-04', 1, ?, ?)", lotto, now - 120_000, now - 60_000)).lastId;
    await run("INSERT INTO system_status (name, `value`, updated_at) VALUES ('auto_pay_held', ?, 1)", JSON.stringify({ [round]: 95000 }));
  });
  afterEach(() => vi.unstubAllEnvs());

  test("sends a held round once, by name, and nothing more while nothing changes", async () => {
    expect(await sendResultAlerts(now, fetcher)).toBe(1);
    expect(pushed).toHaveLength(1);
    expect(pushed[0].to).toBe(USER);
    expect(pushed[0].text).toContain("หวยทดสอบ");
    expect(pushed[0].text).toContain("950");
    expect(await sendResultAlerts(now + 20_000, fetcher)).toBe(0);
    expect(pushed).toHaveLength(1);
    expect(await lineAlertStatus()).toEqual({ at: now, error: null });
  });

  test("a refused push is shown, kept, and sent on a later try", async () => {
    fail = true;
    expect(await sendResultAlerts(now, fetcher)).toBe(0);
    expect((await lineAlertStatus())?.error).toContain("429");
    fail = false;
    // Waits before trying again rather than asking LINE every tick.
    expect(await sendResultAlerts(now + 60_000, fetcher)).toBe(0);
    expect(await sendResultAlerts(now + 6 * 60_000, fetcher)).toBe(1);
    expect(pushed).toHaveLength(1);
  });

  test("off without a token or a recipient", async () => {
    vi.stubEnv("LINE_ALERT_TO", "");
    expect(await sendResultAlerts(now, fetcher)).toBe(0);
    expect(pushed).toEqual([]);
  });
});

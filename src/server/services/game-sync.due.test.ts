import { afterEach, expect, test, vi } from "vitest";
import { syncIfDue } from "./game-sync";

const db = vi.hoisted(() => ({ q1: vi.fn(), run: vi.fn(), withLock: vi.fn(async () => ({ ran: false })) }));
vi.mock("@/server/db", async (original) => ({ ...(await original<typeof import("@/server/db")>()), ...db }));

afterEach(() => vi.unstubAllEnvs());

test("the scheduler holds back for an hour after an attempt that brought no games", async () => {
  vi.stubEnv("AMB_API_URL", "https://amb.test");
  vi.stubEnv("AMB_AGENT", "agent");
  vi.stubEnv("AMB_API_KEY", "key");
  const hour = 3_600_000;
  const tried = 10 * hour;
  db.q1.mockImplementation(async (sql: string) => (sql.includes("system_status") ? { updated_at: tried } : { t: null }));
  await syncIfDue(tried + hour / 2);
  expect(db.withLock).not.toHaveBeenCalled();
  await syncIfDue(tried + hour);
  expect(db.withLock).toHaveBeenCalledTimes(1);
});

import { beforeEach, describe, expect, test } from "vitest";
import { q, run } from "@/server/db";
import { getConnection, heartbeat, askContacts, requestConnect, requestDisconnect, sessionClear, sessionGet, sessionSet, updateConnection } from "./store";

const key = Buffer.alloc(32, 7);

describe.skipIf(!process.env.DATABASE_URL)("LINE connection in the database", () => {
  beforeEach(async () => {
    await run("DELETE FROM line_connection");
    await run("DELETE FROM line_session");
  });

  test("is disconnected before anyone asked", async () => {
    expect(await getConnection()).toMatchObject({ wanted: false, status: "disconnected", requestedAt: 0, workerSeenAt: null });
  });

  test("a worker heartbeat does not ask for a connection", async () => {
    await heartbeat(500);
    expect(await getConnection()).toMatchObject({ wanted: false, status: "disconnected", workerSeenAt: 500 });
  });

  test("connect starts a request once", async () => {
    expect(await requestConnect(1000)).toBe(true);
    expect(await getConnection()).toMatchObject({ wanted: true, status: "connecting", requestedAt: 1000 });
    expect(await requestConnect(2000)).toBe(false);
    expect((await getConnection()).requestedAt).toBe(1000);
  });

  test("connecting again after an error forgets the old session", async () => {
    await requestConnect(1000);
    await sessionSet(key, "token", "old");
    await updateConnection(1000, { status: "error", error: "session" });
    expect(await requestConnect(2000)).toBe(true);
    expect(await sessionGet(key, "token")).toBeUndefined();
    expect(await getConnection()).toMatchObject({ status: "connecting", error: null });
  });

  test("connecting again after a failed sign-in keeps what was saved, so no new scan is needed", async () => {
    await requestConnect(1000);
    await sessionSet(key, "authToken", "fresh");
    await updateConnection(1000, { status: "error", error: "login" });
    expect(await requestConnect(2000)).toBe(true);
    expect(await sessionGet(key, "authToken")).toBe("fresh");
  });

  test("the friend list can be asked for while connected only, and the request is forgotten on disconnect", async () => {
    expect(await askContacts(500)).toBe(false);
    await requestConnect(1000);
    expect(await askContacts(1500)).toBe(false);
    await updateConnection(1000, { status: "connected" });
    expect(await askContacts(2000)).toBe(true);
    expect((await getConnection()).contactsAskedAt).toBe(2000);
    await requestDisconnect(3000);
    expect((await getConnection()).contactsAskedAt).toBe(0);
  });

  test("a report about an older request is dropped", async () => {
    await requestConnect(1000);
    await requestDisconnect(2000);
    await updateConnection(1000, { status: "connected", displayName: "late" });
    expect(await getConnection()).toMatchObject({ status: "disconnected", displayName: null });
  });

  test("disconnect removes the codes, the name and the session at once", async () => {
    await requestConnect(1000);
    await updateConnection(1000, { status: "waiting_pin", pincode: "123456", displayName: "x" });
    await sessionSet(key, "token", "abc");
    await requestDisconnect(2000);
    expect(await getConnection()).toMatchObject({ wanted: false, status: "disconnected", pincode: null, qrUrl: null, displayName: null });
    expect(await q("SELECT 1 FROM line_session")).toHaveLength(0);
  });

  test("session values are stored encrypted and keep their types", async () => {
    await sessionSet(key, "e2ee:u1", { privKey: "secret", keyId: 5 });
    await sessionSet(key, "e2ee:u1", { privKey: "secret2", keyId: 6 });
    await sessionSet(key, "expire", 123);
    expect(await sessionGet(key, "e2ee:u1")).toEqual({ privKey: "secret2", keyId: 6 });
    expect(await sessionGet(key, "expire")).toBe(123);
    expect(JSON.stringify(await q("SELECT * FROM line_session"))).not.toContain("secret");
    await sessionClear();
    expect(await sessionGet(key, "expire")).toBeUndefined();
  });
});

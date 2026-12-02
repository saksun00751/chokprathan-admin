import { beforeEach, describe, expect, test } from "vitest";
import { createRunner, type Connection, type Driver, type LoginEvents, type RunnerStore } from "./runner";

/** In-memory stand-ins for the database and for LINE. */
function world() {
  const row: Connection = { wanted: false, status: "disconnected", requestedAt: 0, contactsAskedAt: 0 };
  const shown: { qrUrl: string | null; pincode: string | null; displayName: string | null; error: string | null } = { qrUrl: null, pincode: null, displayName: null, error: null };
  const failures: string[] = [];
  const w = {
    failures,
    row,
    shown,
    token: false,
    clock: 1_000_000,
    qrLogins: 0,
    tokenLogins: 0,
    stops: 0,
    events: null as LoginEvents | null,
    listens: 0,
    syncs: [] as number[],
    pingFails: false,
    pings: 0,
    lose: () => {},
    succeed: (() => {}) as (name: string) => void,
    fail: () => {},
    connect() {
      Object.assign(row, { wanted: true, status: "connecting", requestedAt: w.clock });
    },
    disconnect() {
      Object.assign(row, { wanted: false, status: "disconnected", requestedAt: w.clock });
    },
  };
  const pending = () =>
    new Promise<{ displayName: string }>((resolve, reject) => {
      w.succeed = (displayName) => resolve({ displayName });
      w.fail = () => reject(new Error("LINE said no: token=abc"));
    });
  const store: RunnerStore = {
    read: async () => ({ ...row }),
    async update(requestedAt, patch) {
      if (requestedAt !== row.requestedAt) return;
      const { status, ...rest } = patch;
      if (status) row.status = status;
      Object.assign(shown, rest);
    },
    heartbeat: async () => {},
    clearSession: async () => void (w.token = false),
  };
  const driver: Driver = {
    hasToken: async () => w.token,
    loginWithQr(events) {
      w.qrLogins++;
      w.events = events;
      return pending();
    },
    loginWithToken() {
      w.tokenLogins++;
      return pending();
    },
    stop: () => void w.stops++,
    listen(onLost) {
      w.listens++;
      w.lose = () => onLost(new Error("push closed"));
    },
    async ping() {
      w.pings++;
      if (w.pingFails) throw new Error("unreachable");
    },
  };
  const runner = createRunner({ store, driver, syncContacts: async (askedAt) => void w.syncs.push(askedAt), now: () => w.clock, onFailure: (step, error) => void failures.push(`${step}: ${(error as Error).message}`) });
  /** One poll, then let finished logins write their result. */
  const tick = async () => {
    await runner.tick();
    await new Promise((r) => setImmediate(r));
  };
  const settle = () => new Promise((r) => setImmediate(r));
  return { ...w, w, tick, settle };
}

let t: ReturnType<typeof world>;
beforeEach(() => void (t = world()));

describe("connecting by QR", () => {
  test("nothing logs in until the owner asks", async () => {
    await t.tick();
    expect(t.w.qrLogins + t.w.tokenLogins).toBe(0);
  });

  test("shows the QR, then the PIN, then the account, and removes both codes", async () => {
    t.w.connect();
    await t.tick();
    t.w.events!.onQr("https://line.me/R/au/q/abc");
    await t.settle();
    expect(t.row.status).toBe("waiting_scan");
    expect(t.shown.qrUrl).toBe("https://line.me/R/au/q/abc");
    t.w.events!.onPin("123456");
    await t.settle();
    expect(t.row.status).toBe("waiting_pin");
    expect(t.shown).toMatchObject({ pincode: "123456", qrUrl: null });
    t.w.succeed("ร้านโชค");
    await t.settle();
    expect(t.row.status).toBe("connected");
    expect(t.shown).toMatchObject({ displayName: "ร้านโชค", qrUrl: null, pincode: null, error: null });
  });

  test("polling during a login does not start a second one", async () => {
    t.w.connect();
    await t.tick();
    await t.tick();
    expect(t.w.qrLogins).toBe(1);
  });

  test("a failed QR login stops with an error code, never the library's message, and does not retry", async () => {
    t.w.connect();
    await t.tick();
    t.w.fail();
    await t.settle();
    expect(t.row.status).toBe("error");
    expect(t.shown.error).toBe("login");
    t.w.clock += 3_600_000;
    await t.tick();
    expect(t.w.qrLogins).toBe(1);
  });

  test("a failure is reported with the step it reached", async () => {
    t.w.connect();
    await t.tick();
    t.w.events!.onQr("u");
    t.w.events!.onPin("1");
    await t.settle();
    t.w.fail();
    await t.settle();
    expect(t.w.failures).toEqual(["waiting_pin: LINE said no: token=abc"]);
  });

  test("a QR login left unfinished for 3 minutes is abandoned", async () => {
    t.w.connect();
    await t.tick();
    t.w.clock += 180_001;
    await t.tick();
    expect(t.row.status).toBe("error");
    expect(t.shown.error).toBe("timeout");
    expect(t.w.stops).toBe(1);
    t.w.succeed("late");
    await t.settle();
    expect(t.row.status).toBe("error");
  });
});

describe("disconnecting", () => {
  test("stops the client and removes the saved session", async () => {
    t.w.connect();
    await t.tick();
    t.w.token = true;
    t.w.succeed("a");
    await t.settle();
    t.w.disconnect();
    await t.tick();
    expect(t.w.stops).toBe(1);
    expect(t.w.token).toBe(false);
  });

  test("a login that finishes after the owner cancelled changes nothing", async () => {
    t.w.connect();
    await t.tick();
    t.w.disconnect();
    await t.tick();
    t.w.succeed("late");
    await t.settle();
    expect(t.row.status).toBe("disconnected");
    expect(t.shown.displayName).toBeNull();
  });

  test("cancelling and asking again before the next poll starts a fresh login", async () => {
    t.w.connect();
    await t.tick();
    t.w.clock += 10;
    t.w.connect();
    await t.tick();
    expect(t.w.stops).toBe(1);
    expect(t.w.qrLogins).toBe(2);
  });
});

describe("after a restart", () => {
  test("reconnects with the saved session, without a new QR", async () => {
    Object.assign(t.row, { wanted: true, status: "connected" });
    t.w.token = true;
    await t.tick();
    expect(t.w.tokenLogins).toBe(1);
    expect(t.w.qrLogins).toBe(0);
  });

  test("a rejected session is retried with growing pauses, then waits for the owner", async () => {
    Object.assign(t.row, { wanted: true, status: "connected" });
    t.w.token = true;
    for (let attempt = 1; attempt <= 5; attempt++) {
      await t.tick();
      expect(t.w.tokenLogins).toBe(attempt);
      t.w.fail();
      await t.settle();
      await t.tick(); // too soon
      expect(t.w.tokenLogins).toBe(attempt);
      t.w.clock += 5_000 * 2 ** attempt;
    }
    expect(t.row.status).toBe("error");
    expect(t.shown.error).toBe("session");
    await t.tick();
    expect(t.w.tokenLogins).toBe(5);
    expect(t.w.qrLogins).toBe(0);
  });

  test("a half-finished QR login is not restarted by itself", async () => {
    Object.assign(t.row, { wanted: true, status: "waiting_scan" });
    await t.tick();
    expect(t.row.status).toBe("error");
    expect(t.w.qrLogins).toBe(0);
  });
});

describe("while connected", () => {
  async function connected() {
    t.w.connect();
    await t.tick();
    t.w.token = true;
    t.w.succeed("a");
    await t.settle();
  }

  test("starts receiving once", async () => {
    await connected();
    await t.tick();
    await t.tick();
    expect(t.w.listens).toBe(1);
  });

  test("reads the friend list only when asked, once per request", async () => {
    await connected();
    await t.tick();
    t.w.clock += 3_600_000;
    await t.tick();
    expect(t.w.syncs).toEqual([]);
    t.row.contactsAskedAt = 55;
    await t.tick();
    await t.tick();
    expect(t.w.syncs).toEqual([55]);
    t.row.contactsAskedAt = 66;
    await t.tick();
    expect(t.w.syncs).toEqual([55, 66]);
  });

  test("a request answered before a restart is not repeated", async () => {
    Object.assign(t.row, { wanted: true, status: "connected", contactsAskedAt: 55 });
    t.w.token = true;
    await t.tick();
    t.w.succeed("a");
    await t.settle();
    await t.tick();
    expect(t.w.syncs).toEqual([]);
  });

  test("a lost connection is shown and signed in again with the saved session", async () => {
    await connected();
    await t.tick();
    t.w.lose();
    await t.settle();
    expect(t.row.status).toBe("connecting");
    t.w.clock += 60_000;
    await t.tick();
    expect(t.w.tokenLogins).toBe(1);
    t.w.succeed("a");
    await t.settle();
    await t.tick();
    expect(t.w.listens).toBe(2);
    expect(t.row.status).toBe("connected");
  });

  test("LINE not answering three checks in a row counts as lost", async () => {
    await connected();
    await t.tick();
    t.w.pingFails = true;
    for (let i = 0; i < 2; i++) {
      t.w.clock += 60_001;
      await t.tick();
    }
    expect(t.row.status).toBe("connected");
    t.w.clock += 60_001;
    await t.tick();
    expect(t.row.status).toBe("connecting");
  });

  test("a connection that keeps dropping ends in an error instead of looping", async () => {
    await connected();
    for (let i = 0; i < 5; i++) {
      await t.tick();
      t.w.lose();
      await t.settle();
      t.w.clock += 600_000;
      await t.tick();
      t.w.succeed("a");
      await t.settle();
    }
    expect(t.row.status).toBe("error");
    expect(t.shown.error).toBe("lost");
  });

  test("a connection that proves healthy forgets earlier drops", async () => {
    await connected();
    for (let i = 0; i < 8; i++) {
      await t.tick();
      t.w.clock += 60_001;
      await t.tick();
      t.w.lose();
      await t.settle();
      t.w.clock += 600_000;
      await t.tick();
      t.w.succeed("a");
      await t.settle();
    }
    expect(t.row.status).toBe("connected");
  });

  test("a drop reported after disconnecting changes nothing", async () => {
    await connected();
    await t.tick();
    const lose = t.w.lose;
    t.w.disconnect();
    await t.tick();
    t.w.lose = lose;
    t.w.lose();
    await t.settle();
    expect(t.row.status).toBe("disconnected");
  });
});

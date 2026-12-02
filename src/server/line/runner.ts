/**
 * The LINE connection's state machine: reads what the owner asked for, logs in or out, and reports back.
 * Pure: the database and LINE are passed in.
 */
import type { LineError, LineStatus } from "@/domain/line";

export interface Connection {
  wanted: boolean;
  status: LineStatus;
  /** When the owner last pressed connect or disconnect; reports about an older request are dropped. */
  requestedAt: number;
  /** When the owner last asked for the friend list (0: never). */
  contactsAskedAt: number;
}

export interface ConnectionPatch {
  status?: LineStatus;
  qrUrl?: string | null;
  pincode?: string | null;
  displayName?: string | null;
  error?: LineError | null;
}

export interface RunnerStore {
  read(): Promise<Connection>;
  /** Applies the patch only while `requestedAt` is still the latest request. */
  update(requestedAt: number, patch: ConnectionPatch): Promise<void>;
  heartbeat(): Promise<void>;
  clearSession(): Promise<void>;
}

export interface LoginEvents {
  onQr(url: string): void;
  onPin(pin: string): void;
}

export interface Driver {
  hasToken(): Promise<boolean>;
  loginWithQr(events: LoginEvents): Promise<{ displayName: string }>;
  loginWithToken(): Promise<{ displayName: string }>;
  /** Drops the client and whatever login is running; nothing from it may be saved afterwards. */
  stop(): void;
  /** Starts receiving messages with the signed-in client; calls onLost once if receiving breaks. */
  listen(onLost: (error: unknown) => void): void;
  /** Throws when LINE cannot be reached with the signed-in client. */
  ping(): Promise<void>;
}

export const QR_TIMEOUT_MS = 180_000;
export const TOKEN_ATTEMPTS = 5;
const RETRY_BASE_MS = 5_000;
export const PING_EVERY_MS = 60_000;
const PING_FAILURES = 3;

const NO_CODES = { qrUrl: null, pincode: null } as const;

export function createRunner({
  store,
  driver,
  syncContacts,
  now = Date.now,
  onFailure = () => {},
}: {
  store: RunnerStore;
  driver: Driver;
  /** Reads the account's friend list for the page that asked at `askedAt`, to choose whom to record. */
  syncContacts: (askedAt: number) => Promise<void>;
  now?: () => number;
  /** A sign-in, the connection or a refresh failed, at the step the page was showing; for the server log. */
  onFailure?: (step: LineStatus, error: unknown) => void;
}) {
  let attempt: { requestedAt: number; startedAt: number } | null = null;
  let live: number | null = null; // the request the logged-in client belongs to
  let failures = 0;
  let retryAt = 0;
  let request = -1;
  /** What the signed-in client has been doing; replaced with every new one. */
  let client = { listening: false, contactsServed: 0, pingedAt: 0, pingFailures: 0 };

  const abandon = () => {
    if (attempt || live !== null) driver.stop();
    attempt = null;
    live = null;
  };

  /** Sign-ins that fail or connections that drop, one after another, end in an error for the owner. */
  async function giveUpOrRetry(requestedAt: number, error: "session" | "lost") {
    failures++;
    if (failures >= TOKEN_ATTEMPTS) return store.update(requestedAt, { status: "error", error, ...NO_CODES });
    retryAt = now() + RETRY_BASE_MS * 2 ** failures;
    await store.update(requestedAt, { status: "connecting" });
  }

  async function lost(of: typeof client, requestedAt: number, error: unknown) {
    if (of !== client || live !== requestedAt) return;
    abandon();
    onFailure("connected", error);
    await giveUpOrRetry(requestedAt, "lost");
  }

  async function keepUp(requestedAt: number, contactsAskedAt: number) {
    const mine = client;
    if (!mine.listening) {
      mine.listening = true;
      driver.listen((error) => void lost(mine, requestedAt, error).catch(() => {}));
    }
    if (contactsAskedAt > mine.contactsServed) {
      // Marked first: a failed read waits for the owner to ask again.
      mine.contactsServed = contactsAskedAt;
      await syncContacts(contactsAskedAt).catch((error: unknown) => onFailure("connected", error));
    }
    if (now() - mine.pingedAt <= PING_EVERY_MS) return;
    mine.pingedAt = now();
    try {
      await driver.ping();
      mine.pingFailures = 0;
      failures = 0;
    } catch (error) {
      if (++mine.pingFailures >= PING_FAILURES) await lost(mine, requestedAt, error);
    }
  }

  async function start({ requestedAt, contactsAskedAt }: Connection, useToken: boolean) {
    const mine = { requestedAt, startedAt: now() };
    attempt = mine;
    await store.update(requestedAt, { status: "connecting", error: null, ...NO_CODES });
    let step: LineStatus = "connecting";
    const report = (patch: ConnectionPatch) => {
      if (attempt !== mine) return;
      step = patch.status ?? step;
      void store.update(requestedAt, patch).catch(() => {});
    };
    const login = useToken
      ? driver.loginWithToken()
      : driver.loginWithQr({
          onQr: (qrUrl) => report({ status: "waiting_scan", qrUrl, pincode: null }),
          onPin: (pincode) => report({ status: "waiting_pin", pincode, qrUrl: null }),
        });
    // Not awaited: the poll goes on, so the owner can cancel while LINE is still waiting for the scan.
    void login.then(
      async ({ displayName }) => {
        if (attempt !== mine) return;
        attempt = null;
        live = requestedAt;
        client = { listening: false, contactsServed: contactsAskedAt, pingedAt: now(), pingFailures: 0 };
        await store.update(requestedAt, { status: "connected", displayName, error: null, ...NO_CODES });
      },
      async (error: unknown) => {
        if (attempt !== mine) return;
        attempt = null;
        driver.stop();
        onFailure(step, error);
        // The library's own message may carry tokens, so the database keeps only a code.
        if (!useToken) return store.update(requestedAt, { status: "error", error: "login", ...NO_CODES });
        await giveUpOrRetry(requestedAt, "session");
      },
    ).catch(() => {});
  }

  return {
    async tick() {
      await store.heartbeat();
      const row = await store.read();
      if (row.requestedAt !== request) {
        abandon();
        request = row.requestedAt;
        failures = 0;
        retryAt = 0;
      }
      if (!row.wanted) {
        abandon();
        await store.clearSession();
        return;
      }
      if (attempt) {
        if (now() - attempt.startedAt > QR_TIMEOUT_MS) {
          abandon();
          await store.update(row.requestedAt, { status: "error", error: "timeout", ...NO_CODES });
        }
        return;
      }
      if (live === row.requestedAt) return keepUp(row.requestedAt, row.contactsAskedAt);
      if (row.status === "error" || now() < retryAt) return;
      if (await driver.hasToken()) return start(row, true);
      // A QR is only ever shown right after the owner asks, never as a retry.
      if (row.status === "connecting") return start(row, false);
      await store.update(row.requestedAt, { status: "error", error: "interrupted", ...NO_CODES });
    },
  };
}

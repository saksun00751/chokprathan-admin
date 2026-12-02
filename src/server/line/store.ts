import "server-only";
import type { LineError, LineStatus } from "@/domain/line";
import { json, q1, run, tx } from "@/server/db";
import { open, seal } from "./crypto";
import type { Connection, ConnectionPatch } from "./runner";

export interface ConnectionRow extends Connection {
  qrUrl: string | null;
  pincode: string | null;
  displayName: string | null;
  error: LineError | null;
  workerSeenAt: number | null;
}

interface Row {
  wanted: number;
  status: LineStatus;
  requested_at: number;
  qr_url: string | null;
  pincode: string | null;
  display_name: string | null;
  error: LineError | null;
  worker_seen_at: number | null;
  contacts_asked_at: number;
}

/** The one row (id 1); absent until someone connects or the connection service first reports. */
export async function getConnection(): Promise<ConnectionRow> {
  const r = await q1<Row>("SELECT * FROM line_connection WHERE id = 1");
  return {
    wanted: r?.wanted === 1,
    status: r?.status ?? "disconnected",
    requestedAt: Number(r?.requested_at ?? 0),
    contactsAskedAt: Number(r?.contacts_asked_at ?? 0),
    qrUrl: r?.qr_url ?? null,
    pincode: r?.pincode ?? null,
    displayName: r?.display_name ?? null,
    error: r?.error ?? null,
    workerSeenAt: r?.worker_seen_at == null ? null : Number(r.worker_seen_at),
  };
}

const ensureRow = () => run("INSERT IGNORE INTO line_connection (id) VALUES (1)");

export async function heartbeat(now = Date.now()) {
  await ensureRow();
  await run("UPDATE line_connection SET worker_seen_at = ? WHERE id = 1", now);
}

/**
 * False when a connection is already wanted and has not failed. After a rejected session the saved
 * sign-in is dropped (a new QR follows); after any other failure it is kept and tried first, because
 * signing in again and again can get an account restricted.
 */
export async function requestConnect(now = Date.now()): Promise<boolean> {
  await ensureRow();
  return tx(async () => {
    const row = await q1<{ wanted: number; status: LineStatus; error: LineError | null }>("SELECT wanted, status, error FROM line_connection WHERE id = 1 FOR UPDATE");
    if (row?.wanted === 1 && row.status !== "error") return false;
    if (row?.wanted !== 1 || row.error === "session") await sessionClear();
    await run(
      "UPDATE line_connection SET wanted = 1, status = 'connecting', requested_at = ?, qr_url = NULL, pincode = NULL, display_name = NULL, error = NULL, contacts_asked_at = 0 WHERE id = 1",
      now,
    );
    return true;
  });
}

export async function requestDisconnect(now = Date.now()) {
  await ensureRow();
  await tx(async () => {
    await run(
      "UPDATE line_connection SET wanted = 0, status = 'disconnected', requested_at = ?, qr_url = NULL, pincode = NULL, display_name = NULL, error = NULL, contacts_asked_at = 0 WHERE id = 1",
      now,
    );
    await sessionClear();
  });
}

/** Asks for the friend list; false unless connected. */
export async function askContacts(now = Date.now()): Promise<boolean> {
  return (await run("UPDATE line_connection SET contacts_asked_at = ? WHERE id = 1 AND status = 'connected'", now)).changes > 0;
}

const COLUMNS = { status: "status", qrUrl: "qr_url", pincode: "pincode", displayName: "display_name", error: "error" } as const;

export async function updateConnection(requestedAt: number, patch: ConnectionPatch) {
  const entries = Object.entries(patch).filter(([, v]) => v !== undefined) as [keyof typeof COLUMNS, string | null][];
  if (!entries.length) return;
  await run(
    `UPDATE line_connection SET ${entries.map(([k]) => `${COLUMNS[k]} = ?`).join(", ")} WHERE id = 1 AND requested_at = ?`,
    ...entries.map(([k, v]) => (k === "displayName" ? (v?.slice(0, 100) ?? null) : v)),
    requestedAt,
  );
}

export async function sessionGet(key: Buffer, name: string): Promise<unknown> {
  const row = await q1<{ value: string }>("SELECT value FROM line_session WHERE name = ?", name);
  return row ? json.parse<unknown>(open(key, name, row.value), undefined) : undefined;
}

export async function sessionSet(key: Buffer, name: string, value: unknown) {
  const sealed = seal(key, name, JSON.stringify(value));
  await run("INSERT INTO line_session (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = ?", name, sealed, sealed);
}

export async function sessionDelete(name: string) {
  await run("DELETE FROM line_session WHERE name = ?", name);
}

export async function sessionClear() {
  await run("DELETE FROM line_session");
}

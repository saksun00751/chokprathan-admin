/** Who is recorded among the friends of the linked LINE account, and the recorded messages. */
import "server-only";
import { CHAT_PAGE_SIZES, FRIENDS_TTL_MS, type MessageType } from "@/domain/line";
import { json, q, q1, run } from "@/server/db";
import type { SavedMessage } from "./events";
import { flexText } from "./flex";
import { sessionDelete, sessionGet, sessionSet } from "./store";

export const MESSAGES_PER_PAGE = 50;

export interface Friend {
  mid: string;
  name: string;
}

const FRIENDS = "friends";

interface FriendList {
  /** the request it answers */
  askedAt: number;
  savedAt: number;
  failed: boolean;
  friends: Friend[];
}

/**
 * The friend list is never kept. It crosses from the process holding the LINE client to the one
 * answering the page through the database: encrypted, handed over once, then removed. `null`: LINE
 * could not be read. The contacts table holds nobody who was not chosen.
 */
export const saveFriends = (key: Buffer, friends: readonly Friend[] | null, askedAt: number, now = Date.now()) =>
  sessionSet(key, FRIENDS, { askedAt, savedAt: now, failed: friends === null, friends: friends ?? [] });

async function waitingList(key: Buffer, now: number): Promise<FriendList | null> {
  try {
    const list = (await sessionGet(key, FRIENDS)) as FriendList | undefined;
    return list && now - list.savedAt <= FRIENDS_TTL_MS ? list : null;
  } catch {
    return null; // sealed with an earlier key
  }
}

/** The answer to the request made at `askedAt`, removed as it is read; null while there is none. */
export async function takeFriends(key: Buffer, askedAt: number, now = Date.now()): Promise<{ failed: boolean; friends: Friend[] } | null> {
  const list = await waitingList(key, now);
  if (list?.askedAt !== askedAt) return null;
  await sessionDelete(FRIENDS);
  return { failed: list.failed, friends: list.friends };
}

export async function dropExpiredFriends(key: Buffer, now = Date.now()) {
  if (!(await waitingList(key, now))) await sessionDelete(FRIENDS);
}

/** New names for the people kept; nobody is added. */
export async function renameContacts(friends: readonly Friend[], now = Date.now()) {
  const kept = new Map((await q<{ mid: string; name: string }>("SELECT mid, name FROM line_contacts")).map((r) => [r.mid, r.name]));
  for (const f of friends) {
    const name = f.name.slice(0, 100);
    if (kept.has(f.mid) && kept.get(f.mid) !== name) await run("UPDATE line_contacts SET name = ?, updated_at = ? WHERE mid = ?", name, now, f.mid);
  }
}

/** The people kept: the chosen first, then those who only have history. */
export async function listContacts(): Promise<{ mid: string; name: string; recorded: boolean; messages: number }[]> {
  const rows = await q<{ mid: string; name: string; recorded: number; messages: number }>(
    `SELECT c.mid, c.name, c.recorded, (SELECT COUNT(*) FROM line_messages m WHERE m.mid = c.mid) AS messages
     FROM line_contacts c ORDER BY c.recorded DESC, c.name, c.mid`,
  );
  return rows.map((r) => ({ mid: r.mid, name: r.name, recorded: r.recorded === 1, messages: Number(r.messages) }));
}

export const contactName = async (mid: string) => (await q1<{ name: string }>("SELECT name FROM line_contacts WHERE mid = ?", mid))?.name ?? null;

export async function startRecording(mid: string, name: string, now = Date.now()) {
  const short = name.slice(0, 100);
  await run(
    "INSERT INTO line_contacts (mid, name, recorded, updated_at) VALUES (?, ?, 1, ?) ON DUPLICATE KEY UPDATE name = ?, recorded = 1, updated_at = ?",
    mid,
    short,
    now,
    short,
    now,
  );
}

/** Someone no longer chosen and with nothing recorded has no reason to be kept. */
const dropUnused = () =>
  run("DELETE FROM line_contacts WHERE recorded = 0 AND NOT EXISTS (SELECT 1 FROM line_messages m WHERE m.mid = line_contacts.mid)");

export async function stopRecording(mid: string) {
  await run("UPDATE line_contacts SET recorded = 0 WHERE mid = ?", mid);
  await dropUnused();
}

export async function isRecorded(mid: string): Promise<boolean> {
  return !!(await q1("SELECT 1 FROM line_contacts WHERE mid = ? AND recorded = 1", mid));
}

/** LINE may deliver a message again; the first copy (and an unsend) stays. */
export async function saveMessage(m: SavedMessage, now = Date.now()) {
  await run(
    "INSERT IGNORE INTO line_messages (message_id, mid, type, text, raw, sent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    m.id,
    m.mid,
    m.type,
    m.text,
    m.raw,
    m.sentAt,
    now,
  );
}

/** Cards saved before their full text was read: rewritten from the stored JSON. Returns how many changed. */
export async function rewriteCards(): Promise<number> {
  const rows = await q<{ message_id: string; text: string | null; raw: string }>(
    "SELECT message_id, text, raw FROM line_messages WHERE type IN ('FLEX', 'RICH') AND raw IS NOT NULL",
  );
  let changed = 0;
  for (const r of rows) {
    const text = flexText(json.parse<{ contentMetadata?: { FLEX_JSON?: string } }>(r.raw, {}).contentMetadata?.FLEX_JSON);
    if (text === null || text === r.text) continue;
    await run("UPDATE line_messages SET text = ? WHERE message_id = ? AND unsent_at IS NULL", text, r.message_id);
    changed++;
  }
  return changed;
}

export async function unsendMessage(id: string, mid: string, at: number) {
  await run("UPDATE line_messages SET text = NULL, raw = NULL, unsent_at = ? WHERE message_id = ? AND mid = ?", at, id, mid);
}

export async function deleteHistory(mid: string): Promise<number> {
  const removed = (await run("DELETE FROM line_messages WHERE mid = ?", mid)).changes;
  await dropUnused();
  return removed;
}

export async function purgeMessages(sentBefore: number): Promise<number> {
  const removed = (await run("DELETE FROM line_messages WHERE sent_at < ?", sentBefore)).changes;
  await dropUnused();
  return removed;
}

/** Every recorded message in one list, newest first, optionally of the people whose name matches. */
export async function messageFeed(search: string, wanted: number, size: number = CHAT_PAGE_SIZES[0]) {
  const like = `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const total = Number(
    (await q1<{ n: number }>("SELECT COUNT(*) AS n FROM line_messages m JOIN line_contacts c ON c.mid = m.mid WHERE c.name LIKE ?", like))?.n ?? 0,
  );
  // A page past the end (messages deleted meanwhile, a typed address) shows the last one.
  const page = Math.min(wanted, Math.max(1, Math.ceil(total / size)));
  const rows = await q<{ message_id: string; mid: string; name: string; type: MessageType; text: string | null; sent_at: number; unsent_at: number | null }>(
    `SELECT m.message_id, m.mid, c.name, m.type, m.text, m.sent_at, m.unsent_at
     FROM line_messages m JOIN line_contacts c ON c.mid = m.mid
     WHERE c.name LIKE ? ORDER BY m.sent_at DESC, m.message_id DESC LIMIT ? OFFSET ?`,
    like,
    size,
    (page - 1) * size,
  );
  return {
    total,
    page,
    messages: rows.map((r) => ({
      id: r.message_id,
      mid: r.mid,
      name: r.name,
      type: r.type,
      text: r.text,
      sentAt: Number(r.sent_at),
      unsentAt: r.unsent_at === null ? null : Number(r.unsent_at),
    })),
  };
}

/** One conversation: page 1 is the newest messages, each page in reading order. Null for an unknown person. */
export async function chatMessages(mid: string, page: number) {
  const name = await contactName(mid);
  if (name === null) return null;
  const total = Number((await q1<{ n: number }>("SELECT COUNT(*) AS n FROM line_messages WHERE mid = ?", mid))?.n ?? 0);
  const rows = await q<{ message_id: string; type: MessageType; text: string | null; sent_at: number; unsent_at: number | null }>(
    "SELECT message_id, type, text, sent_at, unsent_at FROM line_messages WHERE mid = ? ORDER BY sent_at DESC, message_id DESC LIMIT ? OFFSET ?",
    mid,
    MESSAGES_PER_PAGE,
    (page - 1) * MESSAGES_PER_PAGE,
  );
  return {
    name,
    total,
    messages: rows
      .reverse()
      .map((r) => ({ id: r.message_id, type: r.type, text: r.text, sentAt: Number(r.sent_at), unsentAt: r.unsent_at === null ? null : Number(r.unsent_at) })),
  };
}

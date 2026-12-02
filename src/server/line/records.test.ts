import { beforeEach, describe, expect, test } from "vitest";
import { q, run } from "@/server/db";
import { chatMessages, deleteHistory, isRecorded, listContacts, messageFeed, rewriteCards, purgeMessages, dropExpiredFriends, renameContacts, saveFriends, saveMessage, startRecording, stopRecording, takeFriends, unsendMessage } from "./records";
import { requestDisconnect } from "./store";

const a = "u" + "a".repeat(32);
const b = "u" + "b".repeat(32);
const key = Buffer.alloc(32, 7);
const friends = [{ mid: a, name: "สมชาย" }, { mid: b, name: "Somsri 100%" }];
const rows = () => q<{ mid: string; name: string; recorded: number }>("SELECT mid, name, recorded FROM line_contacts ORDER BY mid");
const msg = (id: string, mid = a, sentAt = 1000, text = "สวัสดี 👋") => ({ id, mid, type: "TEXT" as const, text, sentAt, raw: JSON.stringify({ id, text }) });

describe.skipIf(!process.env.DATABASE_URL)("recorded LINE chats", () => {
  beforeEach(async () => {
    await run("DELETE FROM line_messages");
    await run("DELETE FROM line_contacts");
    await run("DELETE FROM line_session");
  });

  test("the friend list passes through encrypted, is handed over once and is not kept", async () => {
    await saveFriends(key, friends, 10, 1000);
    expect(await rows()).toEqual([]);
    expect(JSON.stringify(await q("SELECT * FROM line_session"))).not.toContain("Somsri");
    expect(await takeFriends(key, 10, 1001)).toEqual({ failed: false, friends });
    expect(await q("SELECT 1 FROM line_session")).toHaveLength(0);
    expect(await takeFriends(key, 10, 1002)).toBeNull();
  });

  test("an answer to an earlier request is not handed to a later one", async () => {
    await saveFriends(key, friends, 10, 1000);
    expect(await takeFriends(key, 11, 1001)).toBeNull();
  });

  test("a list nobody collected is removed after a minute", async () => {
    await saveFriends(key, friends, 10, 1000);
    await dropExpiredFriends(key, 1000 + 59_999);
    expect(await q("SELECT 1 FROM line_session")).toHaveLength(1);
    await dropExpiredFriends(key, 1000 + 60_001);
    expect(await q("SELECT 1 FROM line_session")).toHaveLength(0);
  });

  test("a failed read is handed over as such", async () => {
    await saveFriends(key, null, 10, 1000);
    expect(await takeFriends(key, 10, 1001)).toEqual({ failed: true, friends: [] });
  });

  test("a friend list that cannot be opened is not handed over", async () => {
    await saveFriends(key, friends, 10, 1000);
    expect(await takeFriends(Buffer.alloc(32, 8), 10, 1001)).toBeNull();
  });

  test("disconnecting removes a list on its way", async () => {
    await saveFriends(key, friends, 10, 1000);
    await requestDisconnect(1);
    expect(await takeFriends(key, 10, 1001)).toBeNull();
  });

  test("only chosen people are in the contacts table", async () => {
    expect(await isRecorded(a)).toBe(false);
    await startRecording(a, "สมชาย", 1);
    expect(await isRecorded(a)).toBe(true);
    expect((await rows()).map((r) => r.mid)).toEqual([a]);
  });

  test("unchoosing someone with nothing recorded removes them", async () => {
    await startRecording(a, "สมชาย", 1);
    await stopRecording(a);
    expect(await rows()).toEqual([]);
  });

  test("someone with recorded messages stays, for their name, until the history is gone", async () => {
    await startRecording(a, "สมชาย", 1);
    await saveMessage(msg("1"), 5);
    await stopRecording(a);
    expect(await rows()).toEqual([{ mid: a, name: "สมชาย", recorded: 0 }]);
    await deleteHistory(a);
    expect(await rows()).toEqual([]);
  });

  test("deleting the history of someone still chosen keeps them chosen", async () => {
    await startRecording(a, "สมชาย", 1);
    await saveMessage(msg("1"), 5);
    await deleteHistory(a);
    expect(await isRecorded(a)).toBe(true);
  });

  test("a refresh updates the names of those kept and adds nobody", async () => {
    await startRecording(a, "สมชาย", 1);
    await renameContacts([{ mid: a, name: "สมชาย ใหม่" }, { mid: b, name: "x" }], 2);
    expect(await rows()).toEqual([{ mid: a, name: "สมชาย ใหม่", recorded: 1 }]);
  });

  test("the kept people are listed, the chosen first", async () => {
    await startRecording(b, "Somsri", 1);
    await saveMessage(msg("1", b), 5);
    await stopRecording(b);
    await startRecording(a, "สมชาย", 1);
    expect(await listContacts()).toEqual([
      { mid: a, name: "สมชาย", recorded: true, messages: 0 },
      { mid: b, name: "Somsri", recorded: false, messages: 1 },
    ]);
  });

  describe("with two people chosen", () => {
    beforeEach(async () => {
      await startRecording(a, "สมชาย", 1);
      await startRecording(b, "Somsri 100%", 1);
    });

  test("the same message arriving again is saved once", async () => {
    await saveMessage(msg("1"), 5);
    await saveMessage(msg("1", a, 1000, "changed"), 6);
    const page = await chatMessages(a, 1);
    expect(page?.total).toBe(1);
    expect(page?.messages[0]).toMatchObject({ id: "1", text: "สวัสดี 👋", unsentAt: null });
  });

  test("the JSON is stored with the message and removed when it is unsent", async () => {
    await saveMessage(msg("1"), 5);
    const stored = () => q<{ raw: string | null }>("SELECT raw FROM line_messages WHERE message_id = '1'");
    expect(JSON.parse((await stored())[0].raw!)).toEqual({ id: "1", text: "สวัสดี 👋" });
    await unsendMessage("1", a, 9);
    expect((await stored())[0].raw).toBeNull();
  });

  test("cards saved as their summary are rewritten as their full text, once", async () => {
    const FLEX_JSON = JSON.stringify({ type: "bubble", body: { type: "box", layout: "vertical", contents: [{ type: "text", text: "เต็ม" }] } });
    const raw = JSON.stringify({ contentMetadata: { FLEX_JSON, ALT_TEXT: "สรุป" } });
    await saveMessage({ ...msg("1", a, 1), type: "FLEX", text: "สรุป", raw }, 5);
    await saveMessage({ ...msg("2", a, 2), type: "FLEX", text: null, raw }, 5);
    await saveMessage({ ...msg("3", a, 3), type: "FLEX", text: "สรุป", raw: null }, 5);
    expect(await rewriteCards()).toBe(2);
    expect((await chatMessages(a, 1))?.messages.map((m) => m.text)).toEqual(["เต็ม", "เต็ม", "สรุป"]);
    expect(await rewriteCards()).toBe(0);
  });

  test("unsending removes the content, only for its sender, and a repeat does not bring it back", async () => {
    await saveMessage(msg("1"), 5);
    await unsendMessage("1", b, 9);
    expect((await chatMessages(a, 1))?.messages[0].text).not.toBeNull();
    await unsendMessage("1", a, 9);
    await saveMessage(msg("1"), 10);
    expect((await chatMessages(a, 1))?.messages[0]).toMatchObject({ text: null, unsentAt: 9 });
  });

  test("the feed lists every message on its own, newest first, whoever sent it", async () => {
    expect((await messageFeed("", 1)).total).toBe(0);
    await saveMessage(msg("1", a, 1000, "หนึ่ง"), 5);
    await saveMessage(msg("2", b, 2000, "สอง"), 5);
    await saveMessage({ ...msg("3", a, 3000), type: "IMAGE", text: null }, 5);
    const feed = await messageFeed("", 1);
    expect(feed.total).toBe(3);
    expect(feed.messages).toEqual([
      { id: "3", mid: a, name: "สมชาย", type: "IMAGE", text: null, sentAt: 3000, unsentAt: null },
      { id: "2", mid: b, name: "Somsri 100%", type: "TEXT", text: "สอง", sentAt: 2000, unsentAt: null },
      { id: "1", mid: a, name: "สมชาย", type: "TEXT", text: "หนึ่ง", sentAt: 1000, unsentAt: null },
    ]);
    await unsendMessage("2", b, 2500);
    expect((await messageFeed("", 1)).messages[1]).toMatchObject({ text: null, unsentAt: 2500 });
  });

  test("the feed searches names literally", async () => {
    await saveMessage(msg("1", a, 1000), 5);
    await saveMessage(msg("2", b, 2000), 5);
    expect((await messageFeed("100%", 1)).messages.map((m) => m.mid)).toEqual([b]);
    expect((await messageFeed("%", 1)).total).toBe(1);
  });

  test("the feed takes the page size asked for and stops at the last page", async () => {
    for (let i = 1; i <= 30; i++) await saveMessage(msg(String(i), a, i), 5);
    expect(await messageFeed("", 1, 25)).toMatchObject({ total: 30, page: 1 });
    expect((await messageFeed("", 1, 25)).messages).toHaveLength(25);
    const past = await messageFeed("", 9, 25);
    expect(past.page).toBe(2);
    expect(past.messages.map((m) => m.sentAt)).toEqual([5, 4, 3, 2, 1]);
    expect(await messageFeed("nobody", 9, 25)).toMatchObject({ total: 0, page: 1, messages: [] });
  });

  test("the feed is paged, page 1 holding the newest", async () => {
    for (let i = 1; i <= 55; i++) await saveMessage(msg(String(i), a, i), 5);
    expect((await messageFeed("", 1, 50)).messages.map((m) => m.sentAt)).toEqual(Array.from({ length: 50 }, (_, i) => 55 - i));
    expect((await messageFeed("", 2, 50)).messages.map((m) => m.sentAt)).toEqual([5, 4, 3, 2, 1]);
  });

  test("messages are read oldest first, with page 1 holding the newest", async () => {
    for (let i = 1; i <= 55; i++) await saveMessage(msg(String(i), a, i), 5);
    const newest = await chatMessages(a, 1);
    expect(newest?.messages.map((m) => m.sentAt)).toEqual(Array.from({ length: 50 }, (_, i) => i + 6));
    expect((await chatMessages(a, 2))?.messages.map((m) => m.sentAt)).toEqual([1, 2, 3, 4, 5]);
    expect(await chatMessages("u" + "c".repeat(32), 1)).toBeNull();
  });

  test("a person's history can be removed", async () => {
    await saveMessage(msg("1"), 5);
    await saveMessage(msg("2", b), 5);
    expect(await deleteHistory(a)).toBe(1);
    expect((await messageFeed("", 1)).messages.map((m) => m.mid)).toEqual([b]);
  });

  test("messages older than the limit are removed", async () => {
    await saveMessage(msg("1", a, 100), 5);
    await saveMessage(msg("2", a, 900), 5);
    await saveMessage(msg("3", b, 100), 5);
    expect(await purgeMessages(500)).toBe(2);
    expect((await messageFeed("", 1)).messages.map((m) => m.id)).toEqual(["2"]);
  });
  });
});

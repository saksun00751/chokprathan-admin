import { describe, expect, test } from "vitest";
import { handleEvent, packSync, unpackSync, type IncomingEvent, type MessageSink, type SavedMessage } from "./events";

const me = "u" + "0".repeat(32);
const picked = "u" + "a".repeat(32);
const other = "u" + "b".repeat(32);

function sink({ failDecrypt = false } = {}) {
  const saved: SavedMessage[] = [];
  const unsent: [string, string, number][] = [];
  const decrypted: string[] = [];
  const s: MessageSink = {
    isRecorded: async (mid) => mid === picked,
    async decrypt(message) {
      decrypted.push(String(message.id));
      if (failDecrypt) throw new Error("no key");
      return { ...message, text: "ถอดรหัสแล้ว" };
    },
    save: async (m) => void saved.push(m),
    unsend: async (id, mid, at) => void unsent.push([id, mid, at]),
  };
  return { s, saved, unsent, decrypted };
}

const receive = (from: string, extra: Record<string, unknown> = {}): IncomingEvent => ({
  type: "RECEIVE_MESSAGE",
  createdTime: 2000,
  message: { id: "100", from, to: me, toType: "USER", contentType: "NONE", createdTime: 1000, text: "สวัสดี", ...extra },
});

describe("what is recorded from LINE", () => {
  test("a text from a chosen person is saved", async () => {
    const t = sink();
    await handleEvent(receive(picked), t.s, me);
    expect(t.saved).toEqual([{ id: "100", mid: picked, type: "TEXT", text: "สวัสดี", sentAt: 1000, raw: expect.any(String) }]);
  });

  test.each(["FLEX", "RICH"])("a %s card keeps the summary LINE gives for it", async (contentType) => {
    const t = sink();
    await handleEvent(receive(picked, { contentType, text: undefined, contentMetadata: { ALT_TEXT: "รับเงิน 100 บาท" } }), t.s, me);
    expect(t.saved[0]).toMatchObject({ type: contentType, text: "รับเงิน 100 บาท" });
  });

  test("a card is saved as its full text when it can be read", async () => {
    const t = sink();
    const FLEX_JSON = JSON.stringify({ type: "bubble", body: { type: "box", layout: "baseline", contents: [{ type: "text", text: "ยอดเงิน" }, { type: "text", text: "100" }] } });
    await handleEvent(receive(picked, { contentType: "FLEX", text: undefined, contentMetadata: { FLEX_JSON, ALT_TEXT: "สรุป" } }), t.s, me);
    expect(t.saved[0].text).toBe("ยอดเงิน 100");
  });

  test("a card without a summary, and other kinds, keep no text", async () => {
    const t = sink();
    await handleEvent(receive(picked, { contentType: "FLEX", text: undefined, contentMetadata: {} }), t.s, me);
    await handleEvent(receive(picked, { contentType: "IMAGE", text: undefined, contentMetadata: { ALT_TEXT: "x" } }), t.s, me);
    expect(t.saved.map((m) => m.text)).toEqual([null, null]);
  });

  test("the message as LINE sent it is kept as JSON, whatever its type", async () => {
    const t = sink();
    await handleEvent(receive(picked, { contentType: "FLEX", text: undefined, contentMetadata: { ALT_TEXT: "การ์ด" }, createdTime: BigInt(5000) }), t.s, me);
    expect(JSON.parse(t.saved[0].raw!)).toEqual({ id: "100", from: picked, to: me, toType: "USER", contentType: "FLEX", createdTime: "5000", contentMetadata: { ALT_TEXT: "การ์ด" } });
  });

  test("the JSON holds the decrypted text and no encrypted or binary data", async () => {
    const t = sink();
    await handleEvent(receive(picked, { chunks: [Buffer.from("cipher")], text: undefined, extra: { key: new Uint8Array([1, 2, 3]) } }), t.s, me);
    const raw = JSON.parse(t.saved[0].raw!);
    expect(raw.text).toBe("ถอดรหัสแล้ว");
    expect(raw).not.toHaveProperty("chunks");
    expect(raw.extra).toEqual({});
  });

  test("an oversized message is saved without the JSON", async () => {
    const t = sink();
    await handleEvent(receive(picked, { contentMetadata: { big: "x".repeat(300_000) } }), t.s, me);
    expect(t.saved[0]).toMatchObject({ text: "สวัสดี", raw: null });
  });

  test("anyone else is dropped without even being decrypted", async () => {
    const t = sink();
    await handleEvent(receive(other, { chunks: ["x"], text: undefined }), t.s, me);
    expect(t.saved).toEqual([]);
    expect(t.decrypted).toEqual([]);
  });

  test("an encrypted text is decrypted first", async () => {
    const t = sink();
    await handleEvent(receive(picked, { chunks: ["x"], text: undefined }), t.s, me);
    expect(t.saved[0]).toMatchObject({ type: "TEXT", text: "ถอดรหัสแล้ว" });
  });

  test("a message that cannot be decrypted is noted without content", async () => {
    const t = sink({ failDecrypt: true });
    await handleEvent(receive(picked, { chunks: ["x"], text: undefined }), t.s, me);
    expect(t.saved[0]).toMatchObject({ type: "UNREADABLE", text: null });
  });

  test.each([
    ["IMAGE", "IMAGE"],
    [1, "IMAGE"],
    [7, "STICKER"],
    ["FILE", "FILE"],
    [0, "TEXT"],
    [4, "HTML"],
    [6, "CALL"],
    ["FLEX", "FLEX"],
    [18, "CHATEVENT"],
    [22, "FLEX"],
    [99, "OTHER"],
    ["something new", "OTHER"],
  ])("content type %s is kept as %s", async (contentType, type) => {
    const t = sink();
    await handleEvent(receive(picked, { contentType }), t.s, me);
    expect(t.saved[0].type).toBe(type);
    if (type !== "TEXT") expect(t.saved[0].text).toBeNull();
  });

  test("groups, rooms and the owner's own messages are ignored", async () => {
    const t = sink();
    await handleEvent(receive(picked, { toType: "GROUP" }), t.s, me);
    await handleEvent(receive(picked, { toType: 1 }), t.s, me);
    await handleEvent(receive(me), { ...t.s, isRecorded: async () => true }, me);
    await handleEvent({ ...receive(picked), type: "SEND_MESSAGE" }, t.s, me);
    expect(t.saved).toEqual([]);
  });

  test("numbers too large for JavaScript still become the id and time", async () => {
    const t = sink();
    await handleEvent(receive(picked, { toType: 0, createdTime: BigInt(5000) }), t.s, me);
    expect(t.saved[0].sentAt).toBe(5000);
  });

  test("very long text is cut", async () => {
    const t = sink();
    await handleEvent(receive(picked, { text: "ก".repeat(20_000) }), t.s, me);
    expect(t.saved[0].text).toHaveLength(10_000);
  });

  test("an unsent message is reported with who unsent it", async () => {
    const t = sink();
    await handleEvent({ type: "NOTIFIED_DESTROY_MESSAGE", createdTime: 3000, param1: picked, param2: "100" }, t.s, me);
    expect(t.unsent).toEqual([["100", picked, 3000]]);
  });
});

describe("the receiving position kept across restarts", () => {
  test("survives being stored, large numbers included", () => {
    const talk = { revision: 12345, globalRev: 0, individualRev: BigInt(2) ** BigInt(60) };
    expect(unpackSync(JSON.parse(JSON.stringify(packSync(talk))))).toEqual(talk);
  });

  test("is ignored when missing or damaged", () => {
    for (const bad of [undefined, null, "x", {}, { revision: "a", globalRev: "0", individualRev: "0" }]) expect(unpackSync(bad)).toBeNull();
  });
});

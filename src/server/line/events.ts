/**
 * Which LINE events are recorded. Only one-to-one messages received from a chosen person are kept;
 * everything else is dropped before it is decrypted, saved or logged. Pure.
 */
import { contentTypeOf, MESSAGE_MAX, type MessageType } from "@/domain/line";
import { flexText } from "./flex";

export interface IncomingMessage {
  id: string | number | bigint;
  from: string;
  to: string;
  toType: string | number;
  contentType: string | number;
  createdTime: number | bigint;
  text?: string;
  chunks?: unknown[];
  contentMetadata?: Record<string, string>;
}

export interface IncomingEvent {
  type: string | number;
  createdTime: number | bigint;
  param1?: string;
  param2?: string;
  message?: IncomingMessage;
}

export interface SavedMessage {
  id: string;
  mid: string;
  type: MessageType;
  text: string | null;
  sentAt: number;
  /** the message as LINE sent it, as JSON; null when too large to keep */
  raw: string | null;
}

export interface MessageSink {
  isRecorded(mid: string): Promise<boolean>;
  decrypt(message: IncomingMessage): Promise<IncomingMessage>;
  save(message: SavedMessage): Promise<void>;
  unsend(id: string, mid: string, at: number): Promise<void>;
}

const RAW_MAX = 200_000;

/**
 * The received message as JSON. Encrypted parts and binary data (which can hold media keys) are left
 * out; numbers too large for JavaScript become text.
 */
function toJson(message: IncomingMessage): string | null {
  const json = JSON.stringify(message, function (this: Record<string, unknown>, key, value) {
    // `this[key]` is the value before Buffer's own toJSON.
    if (key === "chunks" || this[key] instanceof Uint8Array) return undefined;
    return typeof value === "bigint" ? String(value) : value;
  });
  return json.length > RAW_MAX ? null : json;
}

export async function handleEvent(event: IncomingEvent, sink: MessageSink, me: string) {
  // The sender took a message back: param1 is the chat, param2 the message.
  if (event.type === "NOTIFIED_DESTROY_MESSAGE") {
    if (event.param1 && event.param2) await sink.unsend(event.param2, event.param1, Number(event.createdTime));
    return;
  }
  const message = event.type === "RECEIVE_MESSAGE" ? event.message : undefined;
  if (!message || (message.toType !== "USER" && message.toType !== 0) || message.from === me) return;
  if (!(await sink.isRecorded(message.from))) return;

  let type = contentTypeOf(message.contentType);
  let text: string | null = null;
  let received = message;
  if (type === "TEXT") {
    try {
      if (message.chunks?.length) received = await sink.decrypt(message);
      text = received.text?.slice(0, MESSAGE_MAX) ?? null;
    } catch {
      type = "UNREADABLE";
    }
  } else if (type === "FLEX" || type === "RICH") {
    // A card has no text of its own: its words are read from the card, or else the line LINE shows in notifications.
    text = flexText(message.contentMetadata?.FLEX_JSON) ?? (message.contentMetadata?.ALT_TEXT?.slice(0, MESSAGE_MAX) || null);
  }
  await sink.save({ id: String(message.id), mid: message.from, type, text, sentAt: Number(message.createdTime), raw: toJson(received) });
}

/** Where receiving has got to. LINE resumes from here, so messages sent while the app was down still arrive. */
export interface TalkSync {
  revision: number | bigint;
  globalRev: number | bigint;
  individualRev: number | bigint;
}

const SYNC_KEYS = ["revision", "globalRev", "individualRev"] as const;

export const packSync = (talk: TalkSync) => Object.fromEntries(SYNC_KEYS.map((k) => [k, String(talk[k])]));

export function unpackSync(stored: unknown): TalkSync | null {
  const values = SYNC_KEYS.map((k) => (stored as Record<string, unknown> | null | undefined)?.[k]);
  if (!values.every((v): v is string => typeof v === "string" && /^-?\d+$/.test(v))) return null;
  const [revision, globalRev, individualRev] = values.map((v) => (Number.isSafeInteger(Number(v)) ? Number(v) : BigInt(v)));
  return { revision, globalRev, individualRev };
}

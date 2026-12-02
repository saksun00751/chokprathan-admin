/** The LINE connection as both the service and the back office see it. Pure. */
export const LINE_STATUSES = ["disconnected", "connecting", "waiting_scan", "waiting_pin", "connected", "error"] as const;
export type LineStatus = (typeof LINE_STATUSES)[number];

export const LINE_ERRORS = ["login", "timeout", "session", "interrupted", "lost"] as const;
export type LineError = (typeof LINE_ERRORS)[number];

/** The service reports every few seconds; silence this long means it is not running. */
export const WORKER_STALE_MS = 15_000;

/** LINE's content types, in the order of their numbers. */
const LINE_TYPES = [
  "TEXT", "IMAGE", "VIDEO", "AUDIO", "HTML", "PDF", "CALL", "STICKER", "PRESENCE", "GIFT", "GROUPBOARD", "APPLINK",
  "LINK", "CONTACT", "FILE", "LOCATION", "POSTNOTIFICATION", "RICH", "CHATEVENT", "MUSIC", "PAYMENT", "EXTIMAGE", "FLEX",
] as const;

/** What is kept about a message. TEXT has its content and a card its summary; the rest say what was sent. */
export type MessageType = (typeof LINE_TYPES)[number] | "OTHER" | "UNREADABLE";
export const MESSAGE_MAX = 10_000;

/** LINE sends the content type as its number or its name; it calls plain text "NONE". */
export function contentTypeOf(value: string | number): MessageType {
  if (typeof value === "number") return LINE_TYPES[value] ?? "OTHER";
  if (value === "NONE") return "TEXT";
  return LINE_TYPES.find((t) => t === value) ?? "OTHER";
}

/** The label of a message type; a type without words of its own is shown with LINE's name for it. */
export const typeLabel = (labels: Partial<Record<MessageType, string>> & { OTHER: string }, type: MessageType) => labels[type] ?? `${labels.OTHER}: ${type}`;

/** A LINE user id. */
export const isMid = (v: unknown): v is string => typeof v === "string" && /^u[0-9a-f]{32}$/.test(v);

export const DEFAULT_RETENTION_DAYS = 180;
/** LINE_CHAT_RETENTION_DAYS, a whole number of days; anything else means the default. */
export const retentionDays = (value: string | undefined) => (/^[1-9]\d{0,3}$/.test(value ?? "") ? Number(value) : DEFAULT_RETENTION_DAYS);

/** How long the page waits for LINE's friend list; one nobody collected is removed after a minute. */
export const FRIENDS_WAIT_MS = 30_000;
export const FRIENDS_TTL_MS = 60_000;

/* ---------- the chat list's address ---------- */

export const CHAT_PAGE_SIZES = [25, 50, 100] as const;

export interface ChatFilter {
  search: string;
  page: number;
  size: (typeof CHAT_PAGE_SIZES)[number];
}

export function parseChatFilter(params: Record<string, string | string[] | undefined>): ChatFilter {
  const text = (key: string) => {
    const v = params[key];
    return typeof v === "string" ? v.trim() : "";
  };
  return {
    search: text("q").slice(0, 100),
    page: /^[1-9]\d{0,8}$/.test(text("page")) ? Number(text("page")) : 1,
    size: CHAT_PAGE_SIZES.find((n) => String(n) === text("size")) ?? CHAT_PAGE_SIZES[0],
  };
}

export function chatsHref({ search, page, size }: ChatFilter): string {
  const p = new URLSearchParams();
  if (search) p.set("q", search);
  if (size !== CHAT_PAGE_SIZES[0]) p.set("size", String(size));
  if (page > 1) p.set("page", String(page));
  return p.size ? `/chats?${p}` : "/chats";
}

/** Page numbers to offer: the first, the last and those around the current one; `null` is a gap. */
export function pageNumbers(page: number, pages: number): (number | null)[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pages <= 7) return range(1, pages);
  if (page <= 4) return [...range(1, 5), null, pages];
  if (page >= pages - 3) return [1, null, ...range(pages - 4, pages)];
  return [1, null, ...range(page - 1, page + 1), null, pages];
}

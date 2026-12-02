import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { isMid, retentionDays, WORKER_STALE_MS, type ChatFilter } from "@/domain/line";
import { sessionKey } from "@/server/line/crypto";
import { chatMessages, messageFeed, listContacts } from "@/server/line/records";
import { getConnection } from "@/server/line/store";
import { requireEmployee } from "@/server/session";

/** The LINE connection page (/line), owners only. The QR link is sent to the browser only as a picture. */
export async function getLinePage() {
  const viewer = await requireEmployee("staff.manage");
  if (!viewer.isOwner) redirect("/denied?need=staff.manage");
  await io();
  const key = sessionKey(process.env.LINE_SESSION_KEY);
  const [c, contacts] = await Promise.all([getConnection(), listContacts()]);
  const connection = {
    status: c.status,
    error: c.error,
    pincode: c.pincode,
    displayName: c.displayName,
    qrImage: c.qrUrl ? await QRCode.toDataURL(c.qrUrl, { margin: 2, width: 512 }) : null,
    workerOnline: c.workerSeenAt !== null && Date.now() - c.workerSeenAt < WORKER_STALE_MS,
    keyReady: key !== null,
  };
  return {
    connection,
    contacts,
    retentionDays: retentionDays(process.env.LINE_CHAT_RETENTION_DAYS),
  };
}

/** All recorded messages (/chats). */
export async function getChatsPage({ search, page, size }: ChatFilter) {
  await requireEmployee("chats.view");
  await io();
  return messageFeed(search, page, size);
}

/** One person's recorded messages (/chats/[mid]); null when there is no such person. */
export async function getChatPage(mid: string, page: number) {
  await requireEmployee("chats.view");
  await io();
  return isMid(mid) ? chatMessages(mid, page) : null;
}

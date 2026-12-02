"use server";

import { refresh } from "next/cache";
import { FRIENDS_WAIT_MS, isMid } from "@/domain/line";
import type { Dict } from "@/i18n/dictionaries";
import { serverI18n } from "@/i18n/server";
import type { ActionResult } from "@/lib/action";
import { sessionKey } from "@/server/line/crypto";
import { deleteHistory, startRecording, stopRecording, takeFriends, type Friend } from "@/server/line/records";
import { askContacts, requestConnect, requestDisconnect } from "@/server/line/store";
import { clientInfo } from "@/server/request";
import { audit } from "@/server/services/audit";
import type { Employee } from "@/server/services/employee-auth";
import { limitLocal } from "@/server/services/ratelimit";
import { employeeFor } from "@/server/session";

/** The linked LINE account is the owner's own: nobody else may connect or disconnect it. */
type Gate =
  | { viewer: Employee; ip: string | null; words: Dict["admin"]["line"] }
  | { refusal: { ok: false; error: string } };

async function gate(): Promise<Gate> {
  const [viewer, { t }] = await Promise.all([employeeFor("staff.manage"), serverI18n()]);
  const words = t.admin.line;
  if (!viewer?.isOwner) return { refusal: { ok: false, error: words.ownerOnly } };
  if (!limitLocal(`line:${viewer.id}`, 60, 60_000).ok) return { refusal: { ok: false, error: t.errors.generic.tooFast } };
  return { viewer, words, ip: (await clientInfo()).ip };
}

export async function connectLineAction(): Promise<ActionResult> {
  const g = await gate();
  if ("refusal" in g) return g.refusal;
  if (!(await requestConnect())) return { ok: false, error: g.words.already };
  await audit(g.viewer.id, "line.connect", "line", undefined, Date.now(), g.ip);
  refresh();
  return { ok: true, message: g.words.started };
}

export async function disconnectLineAction(): Promise<ActionResult> {
  const g = await gate();
  if ("refusal" in g) return g.refusal;
  await requestDisconnect();
  await audit(g.viewer.id, "line.disconnect", "line", undefined, Date.now(), g.ip);
  refresh();
  return { ok: true, message: g.words.stopped };
}

/**
 * Chooses whether messages from one person are recorded from now on. The name is the one the owner
 * picked from the list (only the owner can call this); the next list load corrects it from LINE.
 */
export async function setLineRecordingAction(mid: string, on: boolean, name: string): Promise<ActionResult> {
  const g = await gate();
  if ("refusal" in g) return g.refusal;
  if (!isMid(mid) || typeof on !== "boolean" || typeof name !== "string") return { ok: false, error: g.words.unknownPerson };
  if (on) await startRecording(mid, name);
  else await stopRecording(mid);
  await audit(g.viewer.id, on ? "line.record_on" : "line.record_off", mid, undefined, Date.now(), g.ip);
  refresh();
  return { ok: true, message: on ? g.words.recordingOn : g.words.recordingOff };
}

export async function deleteLineHistoryAction(mid: string): Promise<ActionResult> {
  const g = await gate();
  if ("refusal" in g) return g.refusal;
  if (!isMid(mid)) return { ok: false, error: g.words.unknownPerson };
  const removed = await deleteHistory(mid);
  await audit(g.viewer.id, "line.history_delete", mid, { removed }, Date.now(), g.ip);
  refresh();
  return { ok: true, message: g.words.historyDeleted };
}

/** Reads the friend list from LINE, to choose from. It goes to the page and is kept nowhere. */
export async function loadLineContactsAction(): Promise<{ ok: true; friends: Friend[] } | { ok: false; error: string }> {
  const g = await gate();
  if ("refusal" in g) return g.refusal;
  const key = sessionKey(process.env.LINE_SESSION_KEY);
  const askedAt = Date.now();
  if (!key || !(await askContacts(askedAt))) return { ok: false, error: g.words.notConnected };
  // The connection answers on its next poll, possibly from another process.
  while (Date.now() - askedAt < FRIENDS_WAIT_MS) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    const answer = await takeFriends(key, askedAt);
    if (answer) return answer.failed ? { ok: false, error: g.words.loadFailed } : { ok: true, friends: answer.friends };
  }
  return { ok: false, error: g.words.loadFailed };
}

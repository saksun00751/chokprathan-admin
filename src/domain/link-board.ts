import type { LottoGroup, ResultFormat, Schedule } from "@/core/rules/types";
import { mayAutoResult } from "./auto-result";
import { mayLink } from "./lotto-api";

/** Where a lottery sits on the result-API page. */
export type LinkState = "linked" | "off" | "unlinked" | "notLinkable";
export const LINK_STATES: readonly LinkState[] = ["linked", "unlinked", "off", "notLinkable"];

type LottoBits = { format: ResultFormat; schedule: Pick<Schedule, "kind">; group: LottoGroup; autoResult: boolean };

/**
 * A saved link always shows as linked or off, even when the lottery could no longer be linked, so it
 * can still be switched off. A self-drawn game is never waiting for a link: it draws its own result.
 */
export function linkState(l: LottoBits, link: { enabled: boolean } | undefined): LinkState {
  if (link) return link.enabled ? "linked" : "off";
  if (l.autoResult && mayAutoResult(l.group)) return "notLinkable";
  return mayLink(l.format, l.schedule.kind) ? "unlinked" : "notLinkable";
}

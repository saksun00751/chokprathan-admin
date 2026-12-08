import "server-only";
import { apiReady } from "./lotto-sync";
import { lottoApiConfigured } from "@/server/lotto-api";

/**
 * Which closed rounds need a person on the results page, as SQL over `rounds r JOIN lottos l`. The page
 * and the menu count read the same rule, so the number beside the menu is what the page shows.
 *
 * - check: the API answered something a person must decide on (a cancelled draw, or a changed answer),
 *   or the round still holds bets on the dropped front and back threes.
 * - waiting: a linked lottery within half an hour of its draw time whose answer, if any, the system
 *   can pay by itself. Nobody needs to act yet.
 * - type: everything else, typed by staff.
 */
export type Needs = "check" | "waiting" | "type";

/** A draw this long after its draw time with nothing paid is no longer left to the API. */
export const LATE_AFTER_MS = 30 * 60_000;

const THREES = "EXISTS (SELECT 1 FROM bill_items i WHERE i.round_id = r.id AND i.status = 'pending' AND i.bet_type IN ('front3','bottom3'))";

/** The rule, with the one parameter (now) it takes. Without the API tables every round is typed. */
export async function needsSql(now: number): Promise<{ sql: string; params: number[] }> {
  if (!lottoApiConfigured() || !(await apiReady())) return { sql: `(CASE WHEN ${THREES} THEN 'check' ELSE 'type' END)`, params: [] };
  const flagged = "EXISTS (SELECT 1 FROM lotto_api_results f WHERE f.round_id = r.id AND (f.canceled = 1 OR f.changed_at IS NOT NULL))";
  // A Lao answer whose bottom two is not cut from its last four digits is never paid by the system (see laosBoxes).
  const unpayable = "EXISTS (SELECT 1 FROM lotto_api_results f WHERE f.round_id = r.id AND l.format = 'laos4' AND LEFT(RIGHT(f.number, 4), 2) <> f.under_digits)";
  const linked = "EXISTS (SELECT 1 FROM lotto_api_links k WHERE k.lotto_id = r.lotto_id AND k.enabled = 1)";
  return {
    sql: `(CASE WHEN ${flagged} OR ${THREES} THEN 'check'
                WHEN ${linked} AND r.draw_at > ? AND NOT ${unpayable} THEN 'waiting'
                ELSE 'type' END)`,
    params: [now - LATE_AFTER_MS],
  };
}
